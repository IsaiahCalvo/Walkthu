/* Runs the real WT-1 core on a computer. Reads a simulated walk (sensor samples, radio scans,
 * button presses, app commands, link drops) from a file and writes every Bluetooth notification
 * the device would send, with its time, to another file.
 *
 * Input records:  u8 kind | u64 t_us | body
 *   'I' 6 x i16        motion sample        'M' 3 x i16        magnet sample
 *   'B' u32 i16        pressure sample      'W'/'L' u8 n, n x 8 bytes   Wi-Fi / Bluetooth scan
 *   'A' u16 n, n x i16 microphone           'C' u8 n, n bytes  app writes to CONTROL
 *   'K' u8 down        button               'N' u8 up, u16 mtu link up/down
 *   'V' u16 mv, u8 charging  battery        'E'                end
 * Output records: u64 t_us | u8 characteristic | u16 len | bytes */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../core/wt_core.h"
#include "../core/wt_hal.h"
#include "../core/wt_store.h"

#define Q 8192
static uint64_t now_us;
static FILE *fin, *fout;
static struct { wt_imu_t v[Q]; uint64_t t[Q]; int n; } imu;
static struct { wt_mag_t v[Q]; uint64_t t[Q]; int n; } mag;
static struct { wt_baro_t v[256]; uint64_t t[256]; int n; } baro;
static wt_radio_t wifi[128]; static int wifi_n = -1;
static wt_radio_t bles[128]; static int ble_n = -1;
static int16_t aud[64000]; static int aud_n; static uint64_t aud_t0;
static bool sens_on, radio_on, audio_on, btn, link_up, charging, slept;
static uint16_t mtu = 185, batt = 4100;
static uint8_t *store; static const uint32_t S_CAP = 16u * 1024 * 1024 - 2u * 1024 * 1024; /* 14 MB backlog flash, kept in memory */
static uint32_t notify_budget;   /* packets the radio can take this tick (models a busy link) */
static long n_notify, n_full;

uint64_t hal_time_us(void) { return now_us; }
void hal_sensors_enable(bool on) { sens_on = on; if (!on) imu.n = mag.n = baro.n = 0; }
static uint32_t period(uint64_t *t, int n, uint32_t def) { return n > 1 ? (uint32_t)((t[n - 1] - t[0]) / (n - 1)) : def; }
int hal_imu_read(wt_imu_t *o, int max, uint64_t *t0, uint32_t *p) {
  int n = imu.n < max ? imu.n : max; if (!n) return 0;
  memcpy(o, imu.v, n * sizeof *o); *t0 = imu.t[0]; *p = period(imu.t, n, 5000);
  memmove(imu.v, imu.v + n, (imu.n - n) * sizeof *o); memmove(imu.t, imu.t + n, (imu.n - n) * 8); imu.n -= n; return n;
}
int hal_mag_read(wt_mag_t *o, int max, uint64_t *t0, uint32_t *p) {
  int n = mag.n < max ? mag.n : max; if (!n) return 0;
  memcpy(o, mag.v, n * sizeof *o); *t0 = mag.t[0]; *p = period(mag.t, n, 10000);
  memmove(mag.v, mag.v + n, (mag.n - n) * sizeof *o); memmove(mag.t, mag.t + n, (mag.n - n) * 8); mag.n -= n; return n;
}
int hal_baro_read(wt_baro_t *o, int max, uint64_t *t0, uint32_t *p) {
  int n = baro.n < max ? baro.n : max; if (!n) return 0;
  memcpy(o, baro.v, n * sizeof *o); *t0 = baro.t[0]; *p = period(baro.t, n, 40000);
  memmove(baro.v, baro.v + n, (baro.n - n) * sizeof *o); memmove(baro.t, baro.t + n, (baro.n - n) * 8); baro.n -= n; return n;
}
void hal_radio_scan(int mode) { bool on = mode != WT_SCAN_OFF; if (on != radio_on) { radio_on = on; wifi_n = ble_n = -1; } }   /* scan times come from the walk file */
int hal_wifi_poll(wt_radio_t *o, int max) { int n = wifi_n; if (n < 0) return -1; if (n > max) n = max; memcpy(o, wifi, n * sizeof *o); wifi_n = -1; return n; }
int hal_ble_scan_poll(wt_radio_t *o, int max) { int n = ble_n; if (n < 0) return -1; if (n > max) n = max; memcpy(o, bles, n * sizeof *o); ble_n = -1; return n; }
void hal_audio_enable(bool on) { audio_on = on; aud_n = 0; }
int hal_audio_read(int16_t *pcm, int max, uint64_t *t0) {
  int n = aud_n < max ? aud_n : max; if (!n) return 0;
  memcpy(pcm, aud, n * 2); *t0 = aud_t0; aud_t0 += (uint64_t)n * 1000000 / 16000;
  memmove(aud, aud + n, (aud_n - n) * 2); aud_n -= n; return n;
}
bool hal_button_down(void) { return btn; }
static int leds[4]; static long led_on_ticks[4];
void hal_led(int w, bool on) { leds[w] = on; }
uint16_t hal_batt_mv(void) { return batt; }
int hal_batt_soc(void) { return -1; }   /* the simulated board has no gauge: percent comes from voltage */
bool hal_charging(void) { return charging; }
bool hal_usb_power(void) { return charging; }
bool hal_ble_connected(void) { return link_up; }
bool hal_ble_subscribed(void) { return link_up; }   /* the simulated app listens as soon as the link is up */
uint16_t hal_ble_mtu(void) { return mtu; }
int hal_ble_tx_room(void) { return link_up ? (int)notify_budget : 0; }
bool hal_ble_notify(int chr, const uint8_t *d, int len) {
  if (!link_up) return false;
  if (notify_budget == 0) { n_full++; return false; }
  notify_budget--; n_notify++;
  uint16_t l = len; uint8_t c = chr;
  fwrite(&now_us, 8, 1, fout); fwrite(&c, 1, 1, fout); fwrite(&l, 2, 1, fout); fwrite(d, 1, len, fout);
  return true;
}
uint32_t hal_flash_sectors(void) { return S_CAP / WT_STORE_SECTOR; }
bool hal_flash_read(uint32_t a, uint8_t *o, uint32_t n) { if (a + n > S_CAP) return false; memcpy(o, store + a, n); return true; }
bool hal_flash_write(uint32_t a, const uint8_t *d, uint32_t n) { if (a + n > S_CAP) return false; for (uint32_t i = 0; i < n; i++) store[a + i] &= d[i]; return true; }
bool hal_flash_erase(uint32_t sec) { memset(store + sec * WT_STORE_SECTOR, 0xFF, WT_STORE_SECTOR); return true; }
int hal_keep_load(uint8_t *o, int max) { return 0; }
void hal_keep_save(const uint8_t *d, int len) {}
uint8_t hal_reset_reason(void) { return WT_RESET_POWER_ON; }
uint32_t hal_random32(void) { return 0x00B007ED; }   /* fixed, so runs repeat exactly */
void hal_health(wt_health_t *h) { memset(h, 0, sizeof *h); }
void hal_deep_sleep(int wake) { slept = true; }

static int rd(void *p, size_t n) { return fread(p, 1, n, fin) == n; }
int main(int argc, char **argv) {
  if (argc < 3) { fprintf(stderr, "usage: wt1_sim walk.bin out.bin\n"); return 2; }
  fin = fopen(argv[1], "rb"); fout = fopen(argv[2], "wb");
  if (!fin || !fout) { perror("open"); return 1; }
  store = malloc(S_CAP);
  if (!store) { perror("malloc"); return 1; }
  memset(store, 0xFF, S_CAP);   /* erased flash */
  /* link model: at 2M PHY with 7.5-15 ms connection interval an iPad takes ~4-6 packets per 10 ms tick */
  const uint32_t PKTS_PER_TICK = argc > 3 ? atoi(argv[3]) : 6;
  wt_core_init();
  uint8_t kind; uint64_t t; uint64_t tick = 0; long ticks = 0, sens_ticks = 0;
  int have = rd(&kind, 1) && rd(&t, 8);
  while (have) {
    /* advance time in 10 ms ticks until the next record is due */
    while (tick <= t) {
      now_us = tick; notify_budget = PKTS_PER_TICK; wt_core_tick(); ticks++;
      if (sens_on) sens_ticks++;
      for (int i = 0; i < 4; i++) led_on_ticks[i] += leds[i];
      tick += 10000;
    }
    now_us = t;
    if (kind == 'E') break;
    switch (kind) {
      case 'I': { int16_t v[6]; rd(v, 12); if (sens_on && imu.n < Q) { memcpy(&imu.v[imu.n], v, 12); imu.t[imu.n++] = t; } break; }
      case 'M': { int16_t v[3]; rd(v, 6); if (sens_on && mag.n < Q) { memcpy(&mag.v[mag.n], v, 6); mag.t[mag.n++] = t; } break; }
      case 'B': { uint32_t p; int16_t tc; rd(&p, 4); rd(&tc, 2); if (sens_on && baro.n < 256) { baro.v[baro.n].p_raw = p; baro.v[baro.n].t_centi = tc; baro.t[baro.n++] = t; } break; }
      case 'W': case 'L': { uint8_t n; rd(&n, 1); wt_radio_t *dst = kind == 'W' ? wifi : bles; for (int i = 0; i < n; i++) { uint8_t e[8]; rd(e, 8); memcpy(dst[i].addr, e, 6); dst[i].rssi = (int8_t)e[6]; dst[i].ch = e[7]; }
        if (radio_on) { if (kind == 'W') wifi_n = n; else ble_n = n; } break; }
      case 'A': { uint16_t n; rd(&n, 2); int16_t buf[4096]; rd(buf, n * 2); if (audio_on && aud_n + n < 64000) { if (!aud_n) aud_t0 = t; memcpy(aud + aud_n, buf, n * 2); aud_n += n; } break; }
      case 'C': { uint8_t n, b[64]; rd(&n, 1); rd(b, n); if (link_up) wt_core_on_control(b, n); break; }
      case 'K': { uint8_t d; rd(&d, 1); btn = d; break; }
      case 'N': { uint8_t u; uint16_t m; rd(&u, 1); rd(&m, 2); link_up = u; mtu = m; break; }
      case 'V': { uint8_t c; rd(&batt, 2); rd(&c, 1); charging = c; break; }
      default: fprintf(stderr, "bad record %c\n", kind); return 1;
    }
    have = rd(&kind, 1) && rd(&t, 8);
  }
  fclose(fout);
  fprintf(stderr, "{\"ticks\":%ld,\"tracking_ticks\":%ld,\"messages\":%u,\"fragments\":%u,\"stored\":%u,\"dropped\":%u,"
          "\"sensor_msgs\":%u,\"radio_msgs\":%u,\"audio_msgs\":%u,\"marks\":%u,\"notify\":%ld,\"radio_busy\":%ld,"
          "\"backlog_left\":%u,\"slept\":%d,\"state\":%d,\"led_on_ticks\":[%ld,%ld,%ld,%ld]}\n",
          ticks, sens_ticks, wt_stats.msgs, wt_stats.frags, wt_stats.stored_msgs, wt_stats.dropped_msgs,
          wt_stats.sensor_msgs, wt_stats.radio_msgs, wt_stats.audio_msgs, wt_stats.marks, n_notify, n_full, wt_store_used(), slept,
          wt_core_state(), led_on_ticks[0], led_on_ticks[1], led_on_ticks[2], led_on_ticks[3]);
  return 0;
}
