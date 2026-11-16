/* See wt_store.h for the flash layout. */
#include <string.h>
#include "wt_store.h"
#include "wt_hal.h"

#define SECT  WT_STORE_SECTOR
#define SHDR  16u
#define RHDR  10u

typedef struct { uint32_t sec, off; } pos_t;
static struct {
  uint32_t n, gen;          /* sectors in the ring, generation of the write sector */
  bool ok, open;            /* flash present; a write sector exists */
  pos_t w, r, c;            /* write, oldest kept record, next record to send (r <= c <= w) */
  int c_len;                /* length of the record at c, set by wt_store_next */
  bool has_seq; uint16_t last_seq;
} T;
wt_store_stats_t wt_store_stats;
static uint8_t scratch[RHDR + WT_STORE_MAX_REC];

uint16_t wt_crc16(const uint8_t *d, int n, uint16_t crc) {
  for (int i = 0; i < n; i++) {
    crc ^= (uint16_t)d[i] << 8;
    for (int b = 0; b < 8; b++) crc = (crc & 0x8000) ? (uint16_t)(crc << 1) ^ 0x1021 : (uint16_t)(crc << 1);
  }
  return crc;
}
static bool rd(uint32_t sec, uint32_t off, uint8_t *o, uint32_t n) {
  if (hal_flash_read(sec * SECT + off, o, n)) return true;
  wt_store_stats.io_errors++; return false;
}
static bool wr(uint32_t sec, uint32_t off, const uint8_t *d, uint32_t n) {
  if (hal_flash_write(sec * SECT + off, d, n)) return true;
  wt_store_stats.io_errors++; return false;
}
static bool pos_eq(pos_t a, pos_t b) { return a.sec == b.sec && a.off == b.off; }
static uint32_t dist(pos_t a, pos_t b) { return ((b.sec + T.n - a.sec) % T.n) * SECT + b.off - a.off; }

static bool sec_hdr(uint32_t s, uint32_t *gen, bool *done) {
  uint8_t h[SHDR];
  if (!rd(s, 0, h, SHDR)) return false;
  if (h[0] != 'W' || h[1] != 'T' || h[2] != 'S' || h[3] != '1') return false;
  if (wt_crc16(h, 8, 0xFFFF) != (uint16_t)(h[8] | h[9] << 8)) return false;
  *gen = h[4] | h[5] << 8 | h[6] << 16 | (uint32_t)h[7] << 24;
  *done = h[10] != 0xFF;
  return true;
}
static bool blank(uint32_t s, uint32_t from) {
  for (uint32_t o = from; o < SECT; ) {
    uint32_t k = SECT - o < 256 ? SECT - o : 256;
    if (!rd(s, o, scratch, k)) return false;
    for (uint32_t i = 0; i < k; i++) if (scratch[i] != 0xFF) return false;
    o += k;
  }
  return true;
}
/* Record header at p. Returns the message length, 0 if no record starts here. */
static int rec_hdr(pos_t p, uint16_t *seq, bool *delivered, uint16_t *crc) {
  uint8_t h[RHDR];
  if (p.off + RHDR > SECT || !rd(p.sec, p.off, h, RHDR)) return 0;
  if (h[0] != 0xA5 || h[1] != 0x5A) return 0;
  int len = h[2] | h[3] << 8;
  if (len == 0 || len > WT_STORE_MAX_REC || p.off + RHDR + (uint32_t)len > SECT) return 0;
  if (seq) *seq = (uint16_t)(h[4] | h[5] << 8);
  if (crc) *crc = (uint16_t)(h[6] | h[7] << 8);
  if (delivered) *delivered = h[8] != 0xFF;
  return len;
}
/* Reads the record at p into scratch (header included) and checks it. */
static bool rec_ok(pos_t p, int len, uint16_t crc) {
  if (!rd(p.sec, p.off, scratch, RHDR + (uint32_t)len)) return false;
  return wt_crc16(scratch + RHDR, len, wt_crc16(scratch + 2, 4, 0xFFFF)) == crc;
}
static void mark_delivered(pos_t p) { uint8_t z = 0; wr(p.sec, p.off + 8, &z, 1); }
static void mark_done(uint32_t s) { uint8_t z = 0; wr(s, 10, &z, 1); }

/* Move p forward to the next record still kept, or to the write position. */
static void settle(pos_t *p, bool is_read_pos) {
  for (uint32_t guard = 0; guard < T.n * 512u + 16u; guard++) {
    if (p->sec == T.w.sec && p->off >= T.w.off) { p->off = T.w.off; return; }
    bool delivered = false;
    int len = rec_hdr(*p, NULL, &delivered, NULL);
    if (len == 0) {
      if (p->sec == T.w.sec) { p->off = T.w.off; return; }     /* unreadable tail of the write sector */
      if (is_read_pos) mark_done(p->sec);
      p->sec = (p->sec + 1) % T.n; p->off = SHDR;
      continue;
    }
    if (!delivered) return;
    p->off += RHDR + (uint32_t)len;
  }
}

static bool open_sector(uint32_t s) {
  if (!blank(s, 0) && !hal_flash_erase(s)) { wt_store_stats.io_errors++; return false; }
  uint8_t h[SHDR]; memset(h, 0xFF, sizeof h);
  uint32_t g = T.gen + 1;
  h[0] = 'W'; h[1] = 'T'; h[2] = 'S'; h[3] = '1';
  for (int i = 0; i < 4; i++) h[4 + i] = (uint8_t)(g >> (8 * i));
  uint16_t c = wt_crc16(h, 8, 0xFFFF); h[8] = (uint8_t)c; h[9] = (uint8_t)(c >> 8);
  if (!wr(s, 0, h, SHDR)) return false;
  T.gen = g; T.w.sec = s; T.w.off = SHDR;
  return true;
}

void wt_store_init(void) {
  memset(&T, 0, sizeof T); memset(&wt_store_stats, 0, sizeof wt_store_stats);
  T.n = hal_flash_sectors();
  if (T.n < 4) return;
  T.ok = true;
  T.w.sec = T.n - 1; T.w.off = SECT; T.r = T.c = T.w;          /* nothing written yet: first push opens sector 0 */
  uint32_t best = 0, g = 0; bool done;
  for (uint32_t s = 0; s < T.n; s++) {
    uint32_t sg;
    if (sec_hdr(s, &sg, &done) && (!T.open || sg > g)) { T.open = true; best = s; g = sg; }
  }
  if (!T.open) return;
  T.gen = g; T.w.sec = best;
  /* Write position: after the last whole record of the newest sector. A record cut short by a
   * power loss fails its CRC; the flash after it cannot be trusted, so the sector is closed. */
  pos_t p = { best, SHDR };
  for (;;) {
    uint16_t seq, crc;
    int len = rec_hdr(p, &seq, NULL, &crc);
    if (len == 0) break;
    if (!rec_ok(p, len, crc)) { wt_store_stats.corrupt++; mark_delivered(p); break; }
    T.has_seq = true; T.last_seq = seq;
    p.off += RHDR + (uint32_t)len;
  }
  T.w.off = blank(best, p.off) ? p.off : SECT;
  /* Read position: walk back over sectors that still hold undelivered records. */
  uint32_t s = best;
  for (uint32_t i = 1; i < T.n; i++) {
    uint32_t pv = (s + T.n - 1) % T.n, pg;
    if (!sec_hdr(pv, &pg, &done) || done || pg != g - 1) break;
    s = pv; g = pg;
  }
  T.r.sec = s; T.r.off = SHDR;
  settle(&T.r, true);
  T.c = T.r;
  wt_store_stats.recovered_bytes = dist(T.r, T.w);
}

bool wt_store_push(uint16_t seq, const uint8_t *msg, int len) {
  if (!T.ok || len <= 0 || len > WT_STORE_MAX_REC) return false;
  if (T.w.off + RHDR + (uint32_t)len > SECT) {
    uint32_t nx = (T.w.sec + 1) % T.n, old = T.w.sec;
    bool r_at_w = pos_eq(T.r, T.w), c_at_w = pos_eq(T.c, T.w), had = T.open;
    if (had && !r_at_w && nx == T.r.sec) return false;         /* full: never overwrite unsent data */
    if (!open_sector(nx)) return false;
    T.open = true;
    if (r_at_w) { if (had) mark_done(old); T.r = T.w; }
    if (c_at_w) T.c = T.w;
  }
  uint8_t *h = scratch;
  h[0] = 0xA5; h[1] = 0x5A; h[2] = (uint8_t)len; h[3] = (uint8_t)(len >> 8); h[4] = (uint8_t)seq; h[5] = (uint8_t)(seq >> 8);
  memcpy(h + RHDR, msg, len);
  uint16_t c = wt_crc16(h + RHDR, len, wt_crc16(h + 2, 4, 0xFFFF));
  h[6] = (uint8_t)c; h[7] = (uint8_t)(c >> 8); h[8] = 0xFF; h[9] = 0xFF;
  if (!wr(T.w.sec, T.w.off, h, RHDR + (uint32_t)len)) {
    bool at_w_r = pos_eq(T.r, T.w), at_w_c = pos_eq(T.c, T.w);
    T.w.off = SECT;                                            /* do not trust the rest of this sector */
    if (at_w_r) T.r = T.w;
    if (at_w_c) T.c = T.w;
    return false;
  }
  T.w.off += RHDR + (uint32_t)len;
  T.has_seq = true; T.last_seq = seq;
  return true;
}

int wt_store_next(uint8_t *out, int max, uint16_t *seq) {
  if (!T.ok) return 0;
  for (;;) {
    settle(&T.c, false);
    if (pos_eq(T.c, T.w)) return 0;
    uint16_t crc;
    int len = rec_hdr(T.c, seq, NULL, &crc);
    if (len == 0) return 0;
    if (len <= max && rec_ok(T.c, len, crc)) { memcpy(out, scratch + RHDR, len); T.c_len = len; return len; }
    wt_store_stats.corrupt++;                                  /* damaged record: skip it for good */
    bool was_r = pos_eq(T.r, T.c);
    mark_delivered(T.c);
    T.c.off += RHDR + (uint32_t)len;
    if (was_r) { settle(&T.r, true); T.c = T.r; }
  }
}
void wt_store_sent(void) {
  if (!T.ok || pos_eq(T.c, T.w) || T.c_len <= 0) return;
  T.c.off += RHDR + (uint32_t)T.c_len; T.c_len = 0;
  settle(&T.c, false);
}
static void release_one(void) {
  int len = rec_hdr(T.r, NULL, NULL, NULL);
  if (len) { mark_delivered(T.r); T.r.off += RHDR + (uint32_t)len; }
  settle(&T.r, true);
}
void wt_store_release(void) {
  if (!T.ok) return;
  while (!pos_eq(T.r, T.c)) { pos_t b = T.r; release_one(); if (pos_eq(b, T.r)) break; }
}
bool wt_store_ack(uint16_t seq) {
  if (!T.ok) return false;
  pos_t p = T.r; int k = 0; bool found = false;
  while (!pos_eq(p, T.c)) {
    uint16_t s; bool delivered;
    int len = rec_hdr(p, &s, &delivered, NULL);
    if (len == 0) { if (p.sec == T.c.sec) break; p.sec = (p.sec + 1) % T.n; p.off = SHDR; continue; }
    if (!delivered) { k++; if (s == seq) { found = true; break; } }
    p.off += RHDR + (uint32_t)len;
  }
  if (!found) return false;
  while (k-- > 0 && !pos_eq(T.r, T.c)) release_one();
  return true;
}
void wt_store_rewind(void) { T.c = T.r; T.c_len = 0; }
uint32_t wt_store_used(void) { return T.ok ? dist(T.r, T.w) : 0; }
uint32_t wt_store_unsent(void) { return T.ok ? dist(T.c, T.w) : 0; }
uint32_t wt_store_free(void) {
  if (!T.ok) return 0;
  if (!T.open) return T.n * (SECT - SHDR);
  uint32_t between = (T.r.sec + T.n - T.w.sec - 1) % T.n;      /* whole sectors ahead of the write sector */
  return between * (SECT - SHDR) + (SECT - T.w.off);
}
bool wt_store_last_seq(uint16_t *seq) { if (T.has_seq) *seq = T.last_seq; return T.has_seq; }
