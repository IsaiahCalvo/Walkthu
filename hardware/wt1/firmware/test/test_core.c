/* Unit tests for the WT-1 core with a fake hardware layer. */
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <math.h>
#include "../core/wt_core.h"
#include "../core/wt_hal.h"
#include "../core/wt_adpcm.h"

static int fails, checks;
#define CHECK(c) do { checks++; if (!(c)) { fails++; printf("FAIL %s:%d %s\n", __FILE__, __LINE__, #c); } } while (0)

static uint64_t now; static bool link_up = true, btn, sens, slept, charging; static uint16_t mtu = 185, batt = 4000;
static int budget = 1000;
typedef struct { int chr; int len; uint8_t d[260]; } pkt_t;
static pkt_t pk[20000]; static int npk;
static uint8_t store[1 << 20]; static uint32_t s_head, s_len;
uint64_t hal_time_us(void) { return now; }
void hal_sensors_enable(bool on) { sens = on; }
static int imu_pending;
int hal_imu_read(wt_imu_t *o, int max, uint64_t *t0, uint32_t *p) {
  int n = imu_pending < max ? imu_pending : max; imu_pending -= n;
  for (int i = 0; i < n; i++) { memset(&o[i], 0, sizeof o[i]); o[i].az = 4096; o[i].gx = i; }
  *t0 = now - (n ? (n - 1) * 5000 : 0); *p = 5000; return n;
}
int hal_mag_read(wt_mag_t *o, int max, uint64_t *t0, uint32_t *p) { return 0; }
int hal_baro_read(wt_baro_t *o, int max, uint64_t *t0, uint32_t *p) { return 0; }
void hal_radio_scan_enable(bool on) {}
int hal_wifi_poll(wt_radio_t *o, int max) { return -1; }
int hal_ble_scan_poll(wt_radio_t *o, int max) { return -1; }
void hal_audio_enable(bool on) {}
int hal_audio_read(int16_t *pcm, int max, uint64_t *t0) { return 0; }
bool hal_button_down(void) { return btn; }
static bool led[4]; void hal_led(int w, bool on) { led[w] = on; }
uint16_t hal_batt_mv(void) { return batt; }
bool hal_charging(void) { return charging; }
bool hal_ble_connected(void) { return link_up; }
uint16_t hal_ble_mtu(void) { return mtu; }
int hal_ble_tx_room(void) { return link_up ? budget : 0; }
bool hal_ble_notify(int chr, const uint8_t *d, int len) {
  if (!link_up || budget <= 0) return false;
  budget--;
  pk[npk].chr = chr; pk[npk].len = len; memcpy(pk[npk].d, d, len); npk++; return true;
}
bool hal_store_push(const uint8_t *d, int len) { for (int i = 0; i < len; i++) store[(s_head + s_len + i) % sizeof store] = d[i]; s_len += len; return true; }
int hal_store_peek(uint8_t *o, int max) { int n = (int)s_len < max ? (int)s_len : max; for (int i = 0; i < n; i++) o[i] = store[(s_head + i) % sizeof store]; return n; }
void hal_store_drop(int len) { s_head = (s_head + len) % sizeof store; s_len -= len; }
uint32_t hal_store_used(void) { return s_len; }
uint32_t hal_store_free(void) { return sizeof store - s_len; }
void hal_deep_sleep(void) { slept = true; }

static void run(uint64_t us) { for (uint64_t e = now + us; now < e; now += 10000) { imu_pending += 2; budget = 1000; wt_core_tick(); } }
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
  link_up = false; run(3000000); CHECK(s_len > 0);
  uint32_t stored = wt_stats.stored_msgs; CHECK(stored >= 29);
  link_up = true; run(2000000);
  CHECK(s_len == 0);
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
  /* battery bar: 3 lights at 80 %, low-battery event below 10 % */
  batt = 4000; run(6000000); btn = true; run(100000); btn = false; run(100000);
  CHECK(led[1] && led[2] && led[3]);
  batt = 3600; npk = 0; run(6000000); CHECK(events(WT_EV_LOW_BATTERY) == 1);
  /* idle, unplugged, link down for 10 min -> deep sleep */
  link_up = false; run(11u * 60u * 1000000u); CHECK(slept);
  printf("%d checks, %d failed\n", checks, fails);
  return fails != 0;
}
