/* Unit tests for the WT-1 core with a fake hardware layer. */
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <math.h>
#include "../core/wt_core.h"
#include "../core/wt_hal.h"
#include "../core/wt_adpcm.h"
#include "../core/wt_store.h"

static int fails, checks;
#define CHECK(c) do { checks++; if (!(c)) { fails++; printf("FAIL %s:%d %s\n", __FILE__, __LINE__, #c); } } while (0)

static uint64_t now; static bool link_up = true, subscribed = true, btn, sens, slept, charging, usb, audio; static uint16_t mtu = 185, batt = 4000;
static int budget = 1000, tick_budget = 1000, scan_mode, sleep_wake = -1, imu_gyro;
typedef struct { int chr; int len; uint8_t d[260]; } pkt_t;
#define MAX_PK 20000
static pkt_t pk[MAX_PK]; static int npk, pkt_too_long;
/* fake flash: 64 sectors, behaves like NOR (a write can only clear bits), can lose power mid-write */
#define F_SECT 64
static uint8_t flash[F_SECT * 4096]; static uint32_t f_sectors = F_SECT; static int f_erases, f_bad_writes; static long f_cut = -1;
static uint8_t keep[16]; static int keep_n; static uint8_t reset_reason = WT_RESET_POWER_ON; static uint32_t rnd = 0x11223344;
uint64_t hal_time_us(void) { return now; }
void hal_sensors_enable(bool on) { sens = on; }
static int imu_pending;
int hal_imu_read(wt_imu_t *o, int max, uint64_t *t0, uint32_t *p) {
  int n = imu_pending < max ? imu_pending : max; imu_pending -= n;
  for (int i = 0; i < n; i++) { memset(&o[i], 0, sizeof o[i]); o[i].az = 4096; o[i].gx = imu_gyro ? imu_gyro : i; }
  *t0 = now - (n ? (n - 1) * 5000 : 0); *p = 5000; return n;
}
int hal_mag_read(wt_mag_t *o, int max, uint64_t *t0, uint32_t *p) { return 0; }
int hal_baro_read(wt_baro_t *o, int max, uint64_t *t0, uint32_t *p) { return 0; }
void hal_radio_scan(int mode) { scan_mode = mode; }
int hal_wifi_poll(wt_radio_t *o, int max) { return -1; }
int hal_ble_scan_poll(wt_radio_t *o, int max) { return -1; }
void hal_audio_enable(bool on) { audio = on; }
int hal_audio_read(int16_t *pcm, int max, uint64_t *t0) { return 0; }
bool hal_button_down(void) { return btn; }
static bool led[4]; void hal_led(int w, bool on) { led[w] = on; }
uint16_t hal_batt_mv(void) { return batt; }
static int gauge_soc = -1; int hal_batt_soc(void) { return gauge_soc; }
bool hal_charging(void) { return charging; }
bool hal_usb_power(void) { return usb || charging; }
bool hal_ble_connected(void) { return link_up; }
bool hal_ble_subscribed(void) { return subscribed; }
uint16_t hal_ble_mtu(void) { return mtu; }
int hal_ble_tx_room(void) { return link_up ? budget : 0; }
bool hal_ble_notify(int chr, const uint8_t *d, int len) {
  if (!link_up || budget <= 0) return false;
  budget--;
  if (len > (int)sizeof pk[0].d || (chr == WT_CHR_DATA && len > mtu - 3)) { pkt_too_long++; return true; }
  if (npk >= MAX_PK) return true;
  pk[npk].chr = chr; pk[npk].len = len; memcpy(pk[npk].d, d, len); npk++; return true;
}
uint32_t hal_flash_sectors(void) { return f_sectors; }
bool hal_flash_read(uint32_t a, uint8_t *o, uint32_t n) { if (a + n > sizeof flash) return false; memcpy(o, flash + a, n); return true; }
bool hal_flash_write(uint32_t a, const uint8_t *d, uint32_t n) {
  if (a + n > sizeof flash) return false;
  for (uint32_t i = 0; i < n; i++) {
    if (f_cut == 0) return true;                         /* power is gone: nothing more reaches the flash */
    if (f_cut > 0) f_cut--;
    if ((flash[a + i] & d[i]) != d[i]) f_bad_writes++;   /* tried to set a bit without an erase */
    flash[a + i] &= d[i];
  }
  return true;
}
bool hal_flash_erase(uint32_t sec) { if (f_cut == 0) return true; f_erases++; memset(flash + sec * 4096, 0xFF, 4096); return true; }
int hal_keep_load(uint8_t *o, int max) { int n = keep_n < max ? keep_n : max; memcpy(o, keep, n); return n; }
void hal_keep_save(const uint8_t *d, int len) { keep_n = len; memcpy(keep, d, len); }
uint8_t hal_reset_reason(void) { return reset_reason; }
uint32_t hal_random32(void) { return rnd += 0x01010101; }
void hal_health(wt_health_t *h) { h->flags = 0; h->i2c_errors = 7; h->imu_overflows = 2; }
void hal_deep_sleep(int wake) { slept = true; sleep_wake = wake; }

static void run(uint64_t us) { for (uint64_t e = now + us; now < e; now += 10000) { imu_pending += 2; budget = tick_budget; wt_core_tick(); } }
/* reassemble DATA fragments; returns number of complete messages of a type */
static int count_msgs(int type, int *in_order, int *backlog) {
  int n = 0, last = -1; *in_order = 1; if (backlog) *backlog = 0;
  for (int i = 0; i < npk; i++) {
    if (pk[i].chr != WT_CHR_DATA || pk[i].d[2] != 0) continue;   /* first fragment */
    int seq = pk[i].d[0] | pk[i].d[1] << 8;
    if (last >= 0 && seq != ((last + 1) & 0xffff)) *in_order = 0;
    last = seq;
    if (pk[i].d[4] == type) { n++; if (backlog && (pk[i].d[6] & 1)) (*backlog)++; }
  }
  return n;
}
static int events(int code) { int n = 0; for (int i = 0; i < npk; i++) if (pk[i].chr == WT_CHR_DATA && pk[i].d[2] == 0 && pk[i].d[4] == WT_MSG_EVENT && pk[i].d[4 + 12] == code) n++; return n; }

/* ---------- helpers for the tests below ---------- */
typedef struct { int seq, len, flags, type; uint8_t d[1100]; } msg_t;
static msg_t ms[4000]; static int nms, joiner_drops;
/* join DATA fragments the way the app does */
static void collect(void) {
  int cur = -1, have = 0, count = 0;
  nms = 0; joiner_drops = 0;
  for (int i = 0; i < npk && nms < 3999; i++) {
    if (pk[i].chr != WT_CHR_DATA) continue;
    int seq = pk[i].d[0] | pk[i].d[1] << 8, idx = pk[i].d[2];
    if (idx == 0) { if (have) joiner_drops++; cur = seq; have = 0; count = pk[i].d[3]; ms[nms].len = 0; ms[nms].seq = seq; }
    else if (seq != cur || idx != have) { joiner_drops++; have = 0; cur = -1; continue; }
    if (ms[nms].len + pk[i].len - 4 > (int)sizeof ms[0].d) { joiner_drops++; have = 0; cur = -1; continue; }
    memcpy(ms[nms].d + ms[nms].len, pk[i].d + 4, pk[i].len - 4); ms[nms].len += pk[i].len - 4; have++;
    if (have == count) { ms[nms].type = ms[nms].d[0]; ms[nms].flags = ms[nms].d[2]; nms++; have = 0; cur = -1; }
  }
}
static bool in_a_row(void) { for (int i = 1; i < nms; i++) if (ms[i].seq != ((ms[i - 1].seq + 1) & 0xffff)) return false; return true; }
static int chr_pkts(int chr) { int n = 0; for (int i = 0; i < npk; i++) if (pk[i].chr == chr) n++; return n; }
static uint32_t get32(const uint8_t *p) { return p[0] | p[1] << 8 | p[2] << 16 | (uint32_t)p[3] << 24; }
static int find_event(int code) { for (int i = 0; i < nms; i++) if (ms[i].type == WT_MSG_EVENT && ms[i].d[12] == code) return i; return -1; }
static uint32_t event_arg(int code) { collect(); int i = find_event(code); return i < 0 ? 0xdeadbeef : get32(ms[i].d + 16); }
static const uint8_t *last_status(int *len) { for (int i = npk - 1; i >= 0; i--) if (pk[i].chr == WT_CHR_STATUS) { *len = pk[i].len; return pk[i].d; } *len = 0; return NULL; }
static int st_field(int off) { int n; budget = 10; wt_core_on_control((uint8_t[]){WT_CMD_GET_STATUS}, 1); const uint8_t *s = last_status(&n); return s && n > 12 + off ? s[12 + off] : -1; }
#define ST_PCT 2
#define ST_STATE 4
#define ST_RESET 16
#define ST_POWER 17
#define ST_HEALTH 18
static void power_on(uint8_t reason) { reset_reason = reason; now = 0; npk = 0; slept = false; sleep_wake = -1; imu_pending = 0; wt_core_init(); }
static void fresh(void) {
  memset(flash, 0xFF, sizeof flash); keep_n = 0; f_cut = -1; f_sectors = F_SECT;
  link_up = subscribed = true; btn = charging = usb = false; batt = 4000; gauge_soc = -1; mtu = 185; tick_budget = 1000; imu_gyro = 0; pkt_too_long = 0;
  power_on(WT_RESET_POWER_ON);
}
static void ctl(uint8_t op, uint8_t arg) { uint8_t c[2] = {op, arg}; wt_core_on_control(c, 2); }
static void ack(int seq) { uint8_t c[3] = {WT_CMD_ACK, (uint8_t)seq, (uint8_t)(seq >> 8)}; wt_core_on_control(c, 3); }
static void rec(uint8_t *m, int len, int tag) { for (int i = 0; i < len; i++) m[i] = (uint8_t)(tag * 31 + i * 7 + 1); }
/* read, send and release the next stored record; returns its seq or -1, and checks its bytes */
static int take(int len) {
  static uint8_t o[1024], m[1024]; uint16_t seq;
  int n = wt_store_next(o, sizeof o, &seq);
  if (n <= 0) return -1;
  rec(m, len, seq);
  if (n != len || memcmp(o, m, len)) return -2;
  wt_store_sent(); wt_store_release();
  return seq;
}

/* ---------- backlog store: positions and records survive resets and power cuts ---------- */
static void test_store(void) {
  static uint8_t m[1024], o[1024]; uint16_t seq = 0;
  memset(flash, 0xFF, sizeof flash); f_cut = -1; f_bad_writes = 0; f_sectors = F_SECT;
  wt_store_init();
  CHECK(wt_store_used() == 0); CHECK(wt_store_next(o, sizeof o, &seq) == 0); CHECK(!wt_store_last_seq(&seq));
  for (int i = 0; i < 5; i++) { rec(m, 100, 100 + i); CHECK(wt_store_push(100 + i, m, 100)); }
  CHECK(wt_store_used() > 500);
  /* restart: write position and contents are found again */
  wt_store_init();
  CHECK(wt_store_used() > 500); CHECK(wt_store_last_seq(&seq) && seq == 104);
  rec(m, 100, 100); CHECK(wt_store_next(o, sizeof o, &seq) == 100 && seq == 100 && !memcmp(o, m, 100));
  /* two delivered, restart: the read position is found again */
  CHECK(take(100) == 100); CHECK(take(100) == 101);
  wt_store_init();
  CHECK(wt_store_next(o, sizeof o, &seq) == 100 && seq == 102);
  /* sent but not released: comes again after a rewind and after a restart; ack releases up to a number */
  wt_store_sent(); CHECK(wt_store_next(o, sizeof o, &seq) == 100 && seq == 103); wt_store_sent();
  CHECK(wt_store_unsent() > 0 && wt_store_unsent() < wt_store_used());
  CHECK(!wt_store_ack(999)); CHECK(wt_store_ack(102));
  wt_store_rewind(); CHECK(wt_store_next(o, sizeof o, &seq) == 100 && seq == 103);
  wt_store_init(); CHECK(wt_store_next(o, sizeof o, &seq) == 100 && seq == 103);
  wt_store_sent(); CHECK(wt_store_next(o, sizeof o, &seq) == 100 && seq == 104); wt_store_sent();
  CHECK(wt_store_next(o, sizeof o, &seq) == 0);
  CHECK(wt_store_ack(104)); CHECK(wt_store_used() == 0 && wt_store_unsent() == 0);
  wt_store_init(); CHECK(wt_store_used() == 0); CHECK(wt_store_last_seq(&seq) && seq == 104);
  rec(m, 100, 105); CHECK(wt_store_push(105, m, 100)); CHECK(take(100) == 105);

  /* power lost part way through a record (in its header, before its data, in its data):
   * older records stay, the cut one is dropped, writing carries on */
  static const int cuts[3] = {3, 9, 40};
  for (int c = 0; c < 3; c++) {
    memset(flash, 0xFF, sizeof flash); wt_store_init();
    rec(m, 200, 1); wt_store_push(1, m, 200); rec(m, 200, 2); wt_store_push(2, m, 200);
    f_cut = cuts[c]; rec(m, 200, 3); wt_store_push(3, m, 200); f_cut = -1;
    wt_store_init();
    rec(m, 200, 4); CHECK(wt_store_push(4, m, 200));
    wt_store_init();
    CHECK(take(200) == 1); CHECK(take(200) == 2); CHECK(take(200) == 4); CHECK(take(200) == -1);
    CHECK(wt_store_used() == 0);
  }
  /* power lost while starting a new sector */
  memset(flash, 0xFF, sizeof flash); wt_store_init();
  for (int i = 1; i <= 4; i++) { rec(m, 1000, i); CHECK(wt_store_push(i, m, 1000)); }   /* fills sector 0 */
  f_cut = 5; rec(m, 1000, 5); wt_store_push(5, m, 1000); f_cut = -1;
  wt_store_init();
  rec(m, 1000, 6); CHECK(wt_store_push(6, m, 1000));
  wt_store_init();
  for (int i = 1; i <= 4; i++) CHECK(take(1000) == i);
  CHECK(take(1000) == 6); CHECK(take(1000) == -1);

  /* a damaged record (bad CRC) is skipped, the ones around it are fine */
  memset(flash, 0xFF, sizeof flash); wt_store_init();
  for (int i = 1; i <= 3; i++) { rec(m, 100, i); wt_store_push(i, m, 100); }
  { uint8_t *b = &flash[16 + 110 + 10 + 50]; *b &= (uint8_t)~(*b & (uint8_t)-*b); }   /* clear one bit inside record 2 */
  CHECK(take(100) == 1); CHECK(take(100) == 3); CHECK(wt_store_stats.corrupt == 1); CHECK(wt_store_used() == 0);

  /* full: refuses new data instead of overwriting unsent data */
  memset(flash, 0xFF, sizeof flash); wt_store_init();
  int pushed = 0;
  for (;;) { rec(m, 300, pushed); if (!wt_store_push(pushed, m, 300)) break; pushed++; }
  CHECK(pushed == F_SECT * 13);                       /* 13 records of 310 bytes per 4080-byte sector */
  CHECK(wt_store_free() < 4096);
  /* long run around the ring with restarts: order never breaks, nothing repeats, nothing is lost */
  int expect = 0, bad = 0;
  for (int i = 0; i < 40; i++) if (take(300) != expect++) bad++;     /* space comes back a whole sector at a time */
  for (int round = 0; round < 400; round++) {
    for (int i = 0; i < 20; i++) if (take(300) != (expect++ & 0xffff)) bad++;
    for (int i = 0; i < 20; i++) { rec(m, 300, pushed); if (!wt_store_push(pushed & 0xffff, m, 300)) bad++; pushed++; }
    if (round % 7 == 3) wt_store_init();
  }
  CHECK(bad == 0); CHECK(f_erases > 2 * F_SECT); CHECK(f_bad_writes == 0); CHECK(wt_store_stats.io_errors == 0);
  /* no backlog flash at all: nothing crashes, pushes fail */
  f_sectors = 0; wt_store_init(); CHECK(!wt_store_push(1, m, 100)); CHECK(wt_store_used() == 0 && wt_store_free() == 0);
  f_sectors = F_SECT;
}

/* ---------- backlog store against a simple model: 40 000 random steps with power cuts ---------- */
#define MQ 4096
static struct { uint16_t seq; int len; } mq[MQ], redo[MQ];   /* kept records, oldest first; records a cut may bring back */
static int mq_n, mq_sent, redo_n;
static uint32_t lcg = 12345;
static uint32_t rnd_n(uint32_t n) { lcg = lcg * 1664525u + 1013904223u; return (lcg >> 8) % n; }
static void mq_pop(int k) { memmove(mq, mq + k, (mq_n - k) * sizeof mq[0]); mq_n -= k; mq_sent -= k; }
/* next record from the store must be the next one of the model (or one a power cut brought back) */
static bool model_next(bool *none) {
  static uint8_t o[1024], m[1024]; uint16_t seq;
  int n = wt_store_next(o, sizeof o, &seq);
  *none = n == 0;
  if (n == 0) return mq_sent == mq_n;
  for (int i = 0; i < redo_n; i++) if (redo[i].seq == seq) {             /* a released record came back: allowed, in order */
    if (n != redo[i].len) return false;
    memmove(mq + redo_n - i, mq, mq_n * sizeof mq[0]); memcpy(mq, redo + i, (redo_n - i) * sizeof mq[0]);
    mq_n += redo_n - i; redo_n = 0; break;
  }
  redo_n = 0;
  if (mq_sent >= mq_n || mq[mq_sent].seq != seq || mq[mq_sent].len != n) return false;
  rec(m, n, seq);
  return !memcmp(o, m, n);
}
static void test_store_model(void) {
  static uint8_t m[1024];
  int bad = 0, cuts = 0, fulls = 0, pushes = 0; uint16_t seq = 0; bool none;
  memset(flash, 0xFF, sizeof flash); f_cut = -1; f_bad_writes = 0; f_sectors = F_SECT; mq_n = mq_sent = redo_n = 0;
  wt_store_init();
  for (int step = 0; step < 40000 && !bad; step++) {
    /* now and then the app is away for a long time and the flash fills up */
    bool filling = (step / 4000) % 2 == 1;
    uint32_t op = (filling && rnd_n(8)) ? 0 : rnd_n(100);
    if (op < 45) {                                         /* store a message; sometimes the power fails during it */
      int len = 1 + (int)rnd_n(rnd_n(4) ? 300 : 1024);
      bool cut = rnd_n(60) == 0;
      rec(m, len, seq);
      if (cut) f_cut = (long)rnd_n((uint32_t)len + 40);
      bool ok = wt_store_push(seq, m, len);
      if (cut) {
        f_cut = -1; cuts++; wt_store_init(); mq_sent = 0;
        /* the record being written may or may not have made it: look, and follow the store */
        uint16_t last; bool there = wt_store_last_seq(&last) && last == seq;
        if (there && mq_n < MQ) { mq[mq_n].seq = seq; mq[mq_n].len = len; mq_n++; }
      } else if (ok) { if (mq_n < MQ) { mq[mq_n].seq = seq; mq[mq_n].len = len; mq_n++; pushes++; } else bad++; }
      else fulls++;
      seq++;
    } else if (op < 80) {                                  /* hand some to the radio and forget them at once (old app) */
      int k = 1 + (int)rnd_n(12);
      bool cut = rnd_n(80) == 0;
      for (int i = 0; i < k && !bad; i++) {
        if (!model_next(&none)) { bad++; break; }
        if (none) break;
        wt_store_sent(); mq_sent++;
      }
      if (cut) f_cut = (long)rnd_n(6);
      wt_store_release();
      if (cut) { f_cut = -1; cuts++; memcpy(redo, mq, mq_sent * sizeof mq[0]); redo_n = mq_sent; mq_pop(mq_sent); wt_store_init(); mq_sent = 0; }
      else mq_pop(mq_sent);
    } else if (op < 90) {                                  /* send some, acknowledge part of them */
      int k = 1 + (int)rnd_n(12);
      for (int i = 0; i < k && !bad; i++) {
        if (!model_next(&none)) { bad++; break; }
        if (none) break;
        wt_store_sent(); mq_sent++;
      }
      if (mq_sent > 0) { int j = (int)rnd_n((uint32_t)mq_sent); if (!wt_store_ack(mq[j].seq)) bad++; mq_pop(j + 1); }
    } else if (op < 95) { wt_store_rewind(); mq_sent = 0; }   /* link lost */
    else { wt_store_init(); mq_sent = 0; }                    /* reset */
    if ((wt_store_used() == 0) != (mq_n == 0 && redo_n == 0) && redo_n == 0) bad++;
  }
  /* drain: everything the model still holds comes out, in order */
  wt_store_rewind(); mq_sent = 0;
  for (;;) { if (!model_next(&none)) { bad++; break; } if (none) break; wt_store_sent(); mq_sent++; }
  wt_store_release(); CHECK(mq_sent == mq_n); CHECK(wt_store_used() == 0);
  printf("store model: %d stored, %d power cuts, %d refused when full\n", pushes, cuts, fulls);
  CHECK(bad == 0); CHECK(cuts > 300); CHECK(fulls > 0); CHECK(f_bad_writes == 0);
}

/* ---------- nothing is sent, and nothing is forgotten, until the app listens on DATA ---------- */
static void test_subscribe(void) {
  fresh(); subscribed = false;
  ctl(WT_CMD_START, 0); run(2000000);
  CHECK(chr_pkts(WT_CHR_DATA) == 0);
  CHECK(chr_pkts(WT_CHR_STATUS) > 0);                 /* STATUS still works on the bare link */
  CHECK(wt_store_used() > 0);
  int kept = (int)wt_stats.stored_msgs; CHECK(kept >= 20);
  subscribed = true; run(2000000);
  collect();
  CHECK(wt_store_used() == 0); CHECK(joiner_drops == 0); CHECK(in_a_row()); CHECK(ms[0].seq == 0);
  CHECK(ms[0].type == WT_MSG_EVENT && ms[0].d[12] == WT_EV_BOOT);
  int late = 0; for (int i = 0; i < nms; i++) late += ms[i].flags & 1;
  CHECK(late >= kept); CHECK(events(WT_EV_BACKLOG_DONE) == 1);
  /* the app stops listening: data is kept again */
  subscribed = false; npk = 0; run(1000000);
  CHECK(chr_pkts(WT_CHR_DATA) == 0); CHECK(wt_store_used() > 0);
  subscribed = true; run(1000000); CHECK(wt_store_used() == 0);
}

/* ---------- optional acknowledgements: data stays in flash until the app says it has it ---------- */
static void test_ack(void) {
  fresh(); ctl(WT_CMD_START, 0); run(500000);
  CHECK(wt_store_used() == 0);                         /* version 1 behaviour until the app asks */
  wt_core_on_control((uint8_t[]){WT_CMD_ACK}, 1);
  run(1000000); collect();
  CHECK(wt_store_used() > 0); CHECK(wt_store_unsent() == 0);
  ctl(WT_CMD_GET_STATUS, 0); CHECK(st_field(ST_HEALTH) & WT_HEALTH_ACK_MODE);
  int last = ms[nms - 1].seq;
  ack(last); CHECK(wt_store_used() == 0);
  ack(last + 500); CHECK(wt_store_used() == 0);        /* a number never sent is ignored */
  run(1000000); collect(); CHECK(in_a_row());
  int first_open = last + 1, k = -1;
  for (int i = 0; i < nms; i++) if (ms[i].seq == first_open) k = i;
  CHECK(k >= 0);
  static msg_t orig; orig = ms[k < 0 ? 0 : k];
  int sent_before = ms[nms - 1].seq;
  /* link lost with messages not acknowledged; an app that never acks connects next */
  link_up = false; run(1000000); link_up = true; npk = 0; run(2000000);
  collect();
  CHECK(ms[0].seq == first_open); CHECK(ms[0].flags & 1); CHECK(in_a_row()); CHECK(joiner_drops == 0);
  CHECK(ms[0].len == orig.len && !memcmp(ms[0].d + 3, orig.d + 3, orig.len - 3) && ms[0].d[0] == orig.d[0]);   /* same message, same number */
  CHECK(ms[nms - 1].seq > sent_before);
  CHECK(wt_store_used() == 0);                         /* no ack on this connection: released when handed over */
  ctl(WT_CMD_GET_STATUS, 0); CHECK(!(st_field(ST_HEALTH) & WT_HEALTH_ACK_MODE));
  CHECK(events(WT_EV_BACKLOG_DONE) == 1);
  /* partial ack */
  wt_core_on_control((uint8_t[]){WT_CMD_ACK}, 1); npk = 0; run(1000000); collect();
  int mid = ms[nms / 2].seq; ack(mid);
  link_up = false; run(200000); link_up = true; npk = 0; run(1000000); collect();
  CHECK(ms[0].seq == mid + 1); CHECK(in_a_row());
}

/* ---------- a reset in the middle of a walk ---------- */
static void test_reset(void) {
  fresh(); ctl(WT_CMD_START, 1);
  wt_core_on_control((uint8_t[]){WT_CMD_ACK}, 1);        /* right after subscribing, before the next tick: still counts */
  run(1000000); collect();
  CHECK(ms[0].d[12] == WT_EV_BOOT && ms[0].d[19] == WT_RESET_POWER_ON);
  uint32_t id1 = get32(ms[0].d + 16) & 0xFFFFFF;
  { int n; const uint8_t *s = last_status(&n); CHECK(n == 42); CHECK(s[1] == WT_PROTO_VERSION);
    CHECK(st_field(ST_RESET) == WT_RESET_POWER_ON); CHECK(st_field(ST_POWER) == WT_POWER_OK);
    CHECK((get32(s + 12 + 24)) == id1); CHECK(s[12 + 20] == 7 && s[12 + 22] == 2); }
  int acked = ms[nms / 2].seq, last = ms[nms - 1].seq; ack(acked);
  CHECK(keep_n > 0);
  /* watchdog reset: tracking carries on, the app is told, unacknowledged data comes again */
  power_on(WT_RESET_WATCHDOG);
  CHECK(wt_core_state() == WT_STATE_TRACKING); CHECK(sens); CHECK(audio);
  run(1000000); collect();
  CHECK(ms[0].seq == acked + 1); CHECK(in_a_row()); CHECK(joiner_drops == 0);
  int b = find_event(WT_EV_BOOT), st = find_event(WT_EV_START);
  CHECK(b >= 0 && ms[b].seq == last + 1);              /* message numbers carry on across the reset */
  CHECK(b >= 0 && ms[b].d[19] == WT_RESET_WATCHDOG && (get32(ms[b].d + 16) & 0xFFFFFF) != id1);
  CHECK(st == b + 1 && (get32(ms[st].d + 16) & 2));
  CHECK(st_field(ST_RESET) == WT_RESET_WATCHDOG);
  /* power cut or brownout: comes back idle (the battery is the problem), and says so */
  power_on(WT_RESET_BROWNOUT); CHECK(wt_core_state() == WT_STATE_IDLE); CHECK(!sens);
  run(200000); CHECK((event_arg(WT_EV_BOOT) >> 24) == WT_RESET_BROWNOUT);
  ctl(WT_CMD_START, 0); power_on(WT_RESET_POWER_ON); CHECK(wt_core_state() == WT_STATE_IDLE);
  /* app stopped it before the crash: stays stopped */
  ctl(WT_CMD_START, 0); ctl(WT_CMD_STOP, 0); power_on(WT_RESET_CRASH); CHECK(wt_core_state() == WT_STATE_IDLE);
  /* damaged memory is not trusted */
  ctl(WT_CMD_START, 0); keep[4] ^= 1; power_on(WT_RESET_CRASH); CHECK(wt_core_state() == WT_STATE_IDLE);
  /* crash loop: gives up after 3 tries; 30 s of clean running clears the count */
  fresh(); ctl(WT_CMD_START, 0);
  for (int i = 0; i < 3; i++) { power_on(WT_RESET_CRASH); CHECK(wt_core_state() == WT_STATE_TRACKING); run(1000000); }
  power_on(WT_RESET_CRASH); CHECK(wt_core_state() == WT_STATE_IDLE);
  fresh(); ctl(WT_CMD_START, 0);
  for (int i = 0; i < 3; i++) power_on(WT_RESET_CRASH);
  run(31000000); power_on(WT_RESET_CRASH); CHECK(wt_core_state() == WT_STATE_TRACKING);
}

/* ---------- battery steps: warn 15 %, minimum mode 5 %, clean stop 2 % or under 3.50 V for 2 s ---------- */
static void test_battery(void) {
  /* short dips (a radio burst) change nothing: 80 mV at a healthy level, and even a deep one does not stop it */
  fresh(); batt = 3800; power_on(WT_RESET_POWER_ON); ctl(WT_CMD_START, 0); run(3000000);
  batt = 3720; run(600000); batt = 3800; run(3000000); CHECK(events(WT_EV_LOW_BATTERY) == 0);
  batt = 3300; run(600000); batt = 3800; run(3000000);
  CHECK(wt_core_state() == WT_STATE_TRACKING); CHECK(events(WT_EV_STOP) == 0);

  fresh(); batt = 3900; power_on(WT_RESET_POWER_ON);
  imu_gyro = 500; ctl(WT_CMD_START, 1); run(3000000);
  CHECK(audio); CHECK(scan_mode == WT_SCAN_WALK); CHECK(events(WT_EV_LOW_BATTERY) == 0);
  npk = 0; batt = 3700; run(6000000);                    /* 13 % */
  CHECK(events(WT_EV_LOW_BATTERY) == 1); CHECK(event_arg(WT_EV_LOW_BATTERY) <= 15);
  CHECK(st_field(ST_POWER) == WT_POWER_LOW); CHECK(audio); CHECK(scan_mode == WT_SCAN_WALK);
  batt = 3520; run(6000000);                             /* 4 % */
  CHECK(events(WT_EV_LOW_BATTERY) == 2); CHECK(st_field(ST_POWER) == WT_POWER_MINIMUM);
  CHECK(scan_mode == WT_SCAN_MIN); CHECK(!audio); CHECK(wt_core_state() == WT_STATE_TRACKING);
  batt = 3430; run(1500000);                             /* 1 %, but not yet for 2 s */
  CHECK(wt_core_state() == WT_STATE_TRACKING);
  run(2500000);
  CHECK(wt_core_state() == WT_STATE_SLEEP_SOON); CHECK(!sens); CHECK(scan_mode == WT_SCAN_OFF); CHECK(!audio);
  CHECK(events(WT_EV_STOP) == 1); CHECK(event_arg(WT_EV_STOP) == WT_STOP_LOW_BATTERY);
  CHECK(events(WT_EV_LOW_BATTERY) == 3);
  CHECK(st_field(ST_STATE) == WT_STATE_SLEEP_SOON); CHECK(st_field(ST_POWER) == WT_POWER_STOPPING);
  run(1500000); CHECK(slept && sleep_wake == WT_WAKE_USB);
  ctl(WT_CMD_START, 0); CHECK(wt_core_state() == WT_STATE_SLEEP_SOON);   /* will not start again */
  usb = true; run(1000000); CHECK(wt_core_state() == WT_STATE_IDLE);     /* plugged in: back to normal */
  run(6000000); CHECK(st_field(ST_POWER) == WT_POWER_OK); CHECK(st_field(ST_HEALTH) & WT_HEALTH_USB_POWER);
  ctl(WT_CMD_START, 0); CHECK(wt_core_state() == WT_STATE_TRACKING);

  /* the voltage rule alone: under 3.50 V for 2 s stops it even while the smoothed percent is above 2 */
  fresh(); batt = 3800; power_on(WT_RESET_POWER_ON); ctl(WT_CMD_START, 0); run(2000000);
  batt = 3490; run(1200000); CHECK(wt_core_state() == WT_STATE_TRACKING);
  run(1500000); CHECK(wt_core_state() == WT_STATE_SLEEP_SOON); CHECK(wt_batt_pct(wt_core_batt_mv()) > 2);
  /* stop while the app is away: the last data and the stop event wait in flash */
  CHECK(event_arg(WT_EV_STOP) == WT_STOP_LOW_BATTERY);

  /* will not start below 3.60 V without USB power */
  fresh(); batt = 3590; power_on(WT_RESET_POWER_ON); run(100000); npk = 0;
  ctl(WT_CMD_START, 0); CHECK(wt_core_state() == WT_STATE_IDLE); CHECK(events(WT_EV_LOW_BATTERY) == 1);
  usb = true; run(600000); ctl(WT_CMD_START, 0); CHECK(wt_core_state() == WT_STATE_TRACKING);
  /* on USB power nothing is cut back however low the reading */
  batt = 3300; run(6000000); CHECK(wt_core_state() == WT_STATE_TRACKING); CHECK(st_field(ST_POWER) == WT_POWER_OK);

  /* with a fuel gauge its percent wins over the voltage table: 3.70 V reads 13 % by voltage, the gauge says 50 % */
  fresh(); batt = 3800; gauge_soc = 50; power_on(WT_RESET_POWER_ON); ctl(WT_CMD_START, 0); run(2000000);
  npk = 0; batt = 3700; run(6000000);
  CHECK(events(WT_EV_LOW_BATTERY) == 0); CHECK(st_field(ST_PCT) == 50); CHECK(st_field(ST_POWER) == WT_POWER_OK);
  CHECK(wt_core_batt_pct() == 50);
  gauge_soc = 4; run(2000000);                           /* gauge says 4 %: minimum mode though the voltage looks fine */
  CHECK(st_field(ST_POWER) == WT_POWER_MINIMUM); CHECK(!audio); CHECK(wt_core_state() == WT_STATE_TRACKING);
  /* the voltage safety net still stops it when the gauge is too hopeful */
  gauge_soc = 30; batt = 3450; run(3500000); CHECK(wt_core_state() == WT_STATE_SLEEP_SOON);
  CHECK(event_arg(WT_EV_STOP) == WT_STOP_LOW_BATTERY);
  /* a gauge reading over 100 is clamped */
  fresh(); batt = 4100; gauge_soc = 104; power_on(WT_RESET_POWER_ON); run(1000000); CHECK(st_field(ST_PCT) == 100);
}

/* ---------- sleep, radio scan plan, packet sizes ---------- */
static void test_misc(void) {
  /* backlog waiting, no phone: sleeps after 15 min (not 10), and the backlog is there after waking */
  fresh(); link_up = false;
  btn = true; run(1700000); btn = false; run(2000000); CHECK(wt_core_state() == WT_STATE_TRACKING);
  btn = true; run(1700000); btn = false; run(100000); CHECK(wt_core_state() == WT_STATE_IDLE);
  CHECK(wt_store_used() > 0);
  run(11u * 60u * 1000000u); CHECK(!slept);
  run(5u * 60u * 1000000u); CHECK(slept && sleep_wake == WT_WAKE_ANY);
  int stored = (int)wt_stats.stored_msgs;
  link_up = true; power_on(WT_RESET_WOKE); CHECK(wt_core_state() == WT_STATE_IDLE);
  run(2000000); collect();
  CHECK(nms >= stored + 2); CHECK(in_a_row()); CHECK(ms[0].seq == 0); CHECK(wt_store_used() == 0);
  CHECK(events(WT_EV_BACKLOG_DONE) == 1); CHECK(events(WT_EV_BOOT) == 2);
  /* on USB power it never sleeps, even with a full battery (not "charging") */
  fresh(); link_up = false; usb = true; run(20u * 60u * 1000000u); CHECK(!slept);

  /* radio scans slow down when the wearer stands still, speed up at the first movement */
  fresh(); imu_gyro = 500; ctl(WT_CMD_START, 0); run(1000000); CHECK(scan_mode == WT_SCAN_WALK);
  imu_gyro = 0; run(4000000); CHECK(scan_mode == WT_SCAN_WALK);
  run(2000000); CHECK(scan_mode == WT_SCAN_STILL);
  imu_gyro = 500; run(200000); CHECK(scan_mode == WT_SCAN_WALK);
  ctl(WT_CMD_STOP, 0); CHECK(scan_mode == WT_SCAN_OFF);

  /* tracking left on a desk with no phone for 2 h: stops by itself; a moving one does not */
  fresh(); link_up = false; btn = true; run(1700000); btn = false;
  run(7260u * 1000000ull); CHECK(wt_core_state() == WT_STATE_IDLE); CHECK(!sens);
  fresh(); link_up = false; imu_gyro = 500; btn = true; run(1700000); btn = false;
  run(7260u * 1000000ull); CHECK(wt_core_state() == WT_STATE_TRACKING);

  /* smallest MTU and a slow link: long messages still get through, a few packets per tick */
  fresh(); mtu = 23; tick_budget = 6; ctl(WT_CMD_START, 0); run(3000000);
  ctl(WT_CMD_STOP, 0); run(3000000); collect();
  int sensors = 0, wrong = 0;
  for (int i = 0; i < nms; i++) if (ms[i].type == WT_MSG_SENSOR) { sensors++; if (ms[i].len != 28 + 12 * ms[i].d[14]) wrong++; }
  CHECK(sensors >= 29); CHECK(wrong == 0); CHECK(joiner_drops == 0); CHECK(in_a_row()); CHECK(pkt_too_long == 0);
  CHECK(wt_store_used() == 0);
  /* largest MTU: a packet never outgrows the 260-byte buffer */
  fresh(); mtu = 517; ctl(WT_CMD_START, 0); imu_pending = 55; run(1000000); collect();
  int longest = 0; for (int i = 0; i < npk; i++) if (pk[i].chr == WT_CHR_DATA && pk[i].len > longest) longest = pk[i].len;
  CHECK(longest == 260); CHECK(pkt_too_long == 0); CHECK(joiner_drops == 0);

  /* catching up after a stall: at most 60 motion samples per message, none lost */
  fresh(); ctl(WT_CMD_START, 0); imu_pending = 150; run(300000); ctl(WT_CMD_STOP, 0); collect();
  int most = 0, total = 0, big = 0;
  for (int i = 0; i < nms; i++) if (ms[i].type == WT_MSG_SENSOR) { int n = ms[i].d[14]; total += n; if (n > most) most = n; if (ms[i].len > 1024) big++; }
  CHECK(most == 60); CHECK(big == 0); CHECK(total == 150 + 2 * 30);

  /* backlog full while the app is away: the lost messages show as a gap in the message numbers */
  fresh(); link_up = false; ctl(WT_CMD_START, 0); run(150u * 1000000u);
  int lost = (int)wt_stats.dropped_msgs; CHECK(lost > 0);
  ctl(WT_CMD_STOP, 0); lost = (int)wt_stats.dropped_msgs;
  link_up = true; npk = 0; run(5000000); collect();
  int gaps = 0; for (int i = 1; i < nms; i++) gaps += ((ms[i].seq - ms[i - 1].seq) & 0xffff) - 1;
  CHECK(gaps == lost); CHECK(wt_store_used() == 0);
  { int n; const uint8_t *s = last_status(&n); CHECK(n == 42 && (s[12 + 28] | s[12 + 29] << 8) == lost); }
}

static void more_tests(void) { test_store(); test_store_model(); test_subscribe(); test_ack(); test_reset(); test_battery(); test_misc(); }

int main(void) {
  /* battery curve */
  CHECK(wt_batt_pct(4200) == 100); CHECK(wt_batt_pct(3300) == 0);
  CHECK(wt_batt_pct(3870) == 60); CHECK(wt_batt_pct(3950) > 60 && wt_batt_pct(3950) < 80);
  /* ADPCM round trip */
  { int16_t a[2000], b[2000]; uint8_t e[1000]; wt_adpcm_t s1 = {0, 0}, s2 = {0, 0};
    for (int i = 0; i < 2000; i++) a[i] = (int16_t)(8000 * sin(i * 0.07) + 2000 * sin(i * 0.31));
    wt_adpcm_encode(&s1, a, 2000, e); wt_adpcm_decode(&s2, e, 2000, b);
    double err = 0, sig = 0; for (int i = 100; i < 2000; i++) { err += (a[i] - b[i]) * (double)(a[i] - b[i]); sig += a[i] * (double)a[i]; }
    double snr = 10 * log10(sig / err); printf("adpcm SNR %.1f dB\n", snr); CHECK(snr > 20); }

  wt_core_init(); run(100000);
  CHECK(wt_core_state() == WT_STATE_IDLE);
  /* app start */
  uint8_t start[2] = {WT_CMD_START, 0}; wt_core_on_control(start, 2);
  CHECK(wt_core_state() == WT_STATE_TRACKING); CHECK(sens);
  run(2000000);
  int ordered, bl; int ns = count_msgs(WT_MSG_SENSOR, &ordered, &bl);
  printf("sensor msgs in 2 s: %d\n", ns); CHECK(ns >= 19 && ns <= 21); CHECK(ordered);
  /* a 20-sample IMU message (12 + 16 + 240 = 268 bytes) splits into 2 fragments at MTU 185 */
  int two = 0; for (int i = 0; i < npk; i++) if (pk[i].d[2] == 1 && pk[i].d[3] == 2) two++;
  CHECK(two > 15);
  /* short press = mark */
  btn = true; run(200000); btn = false; run(100000);
  CHECK(events(WT_EV_MARK) == 1); CHECK(wt_stats.marks == 1);
  /* link drop: data goes to flash, then comes back in order with the backlog flag */
  link_up = false; run(3000000); CHECK(wt_store_used() > 0);
  uint32_t stored = wt_stats.stored_msgs; CHECK(stored >= 29);
  link_up = true; run(2000000);
  CHECK(wt_store_used() == 0);
  ns = count_msgs(WT_MSG_SENSOR, &ordered, &bl); CHECK(ordered); CHECK(bl >= 29);
  CHECK(events(WT_EV_BACKLOG_DONE) == 1);
  /* hold 1.5 s = stop */
  btn = true; run(1700000); btn = false; run(100000);
  CHECK(wt_core_state() == WT_STATE_IDLE); CHECK(!sens); CHECK(events(WT_EV_STOP) == 1);
  /* hold again = start from the button (works with no app) */
  link_up = false; btn = true; run(1700000); btn = false; run(100000);
  CHECK(wt_core_state() == WT_STATE_TRACKING);
  wt_core_on_control((uint8_t[]){WT_CMD_STOP}, 1);   /* ignored link-down write still handled by core */
  CHECK(wt_core_state() == WT_STATE_IDLE);
  /* time sync reply carries the token and device time */
  link_up = true; npk = 0; now = 123456789;
  uint8_t ts[5] = {WT_CMD_TIME_SYNC, 0x78, 0x56, 0x34, 0x12}; wt_core_on_control(ts, 5);
  CHECK(npk == 1 && pk[0].chr == WT_CHR_CONTROL && pk[0].d[0] == WT_MSG_REPLY);
  uint64_t dt = 0; for (int i = 0; i < 8; i++) dt |= (uint64_t)pk[0].d[4 + i] << (8 * i);
  uint32_t tok = pk[0].d[16] | pk[0].d[17] << 8 | pk[0].d[18] << 16 | (uint32_t)pk[0].d[19] << 24;
  CHECK(dt == 123456789); CHECK(tok == 0x12345678);
  /* battery bar: 3 lights at 80 %, low-battery event below 15 % */
  batt = 4000; run(6000000); btn = true; run(100000); btn = false; run(100000);
  CHECK(led[1] && led[2] && led[3]);
  batt = 3600; npk = 0; run(6000000); CHECK(events(WT_EV_LOW_BATTERY) == 1);
  /* idle, unplugged, link down for 10 min -> deep sleep */
  link_up = false; run(11u * 60u * 1000000u); CHECK(slept);
  more_tests();
  printf("%d checks, %d failed\n", checks, fails);
  return fails != 0;
}
