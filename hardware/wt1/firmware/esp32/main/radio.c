/* Wi-Fi scans for positioning while tracking. Never joins a network.
 * Each scan listens on channels 1, 6 and 11 (where nearly all access points sit) with an active
 * scan: a probe request, then up to 40 ms for the answers. A passive scan would have to wait a
 * whole beacon interval (102 ms) per channel to hear every access point. Every 30 s one scan
 * covers all channels. Scans come every 2.5 s while walking and every 10 s while standing still
 * or when the battery is nearly empty. */
#include <string.h>
#include "board.h"
#include "wt_hal.h"
#include "esp_wifi.h"
#include "esp_event.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

#define SCAN_WALK_US   2500000
#define SCAN_SLOW_US   10000000
#define FULL_SWEEP_US  30000000
static esp_timer_handle_t scan_timer;
static volatile bool enabled, scanning;
static volatile int cur_mode = WT_SCAN_OFF;
static int64_t last_full;
static wt_radio_t res[64]; static volatile int res_n = -1;
static portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;

static void start_scan(void *arg) {
  if (!enabled || scanning) return;
  int64_t now = esp_timer_get_time();
  bool full = last_full == 0 || now - last_full >= FULL_SWEEP_US;
  wifi_scan_config_t c = {
    .show_hidden = true, .scan_type = WIFI_SCAN_TYPE_ACTIVE,
    .scan_time = { .active = { .min = 30, .max = 40 },
                   .passive = 110 },                /* used on channels where the country rules forbid probing: one full beacon interval */
    /* channel_bitmap (ESP-IDF 5.3 and later): bit n = channel n; all zero = every channel */
    .channel_bitmap.ghz_2_channels = full ? 0 : (1u << 1) | (1u << 6) | (1u << 11),
  };
  if (esp_wifi_scan_start(&c, false) == ESP_OK) { scanning = true; if (full) last_full = now; }
}
static void on_event(void *arg, esp_event_base_t base, int32_t id, void *data) {
  if (id != WIFI_EVENT_SCAN_DONE) return;
  scanning = false;
  uint16_t n = 64; static wifi_ap_record_t ap[64];
  if (esp_wifi_scan_get_ap_records(&n, ap) != ESP_OK) return;   /* also frees the driver's list */
  portENTER_CRITICAL(&mux);
  for (int i = 0; i < n; i++) { memcpy(res[i].addr, ap[i].bssid, 6); res[i].rssi = ap[i].rssi; res[i].ch = ap[i].primary; }
  res_n = n;
  portEXIT_CRITICAL(&mux);
}
int hal_wifi_poll(wt_radio_t *out, int max) {
  portENTER_CRITICAL(&mux);
  int n = res_n; if (n > max) n = max;
  if (n >= 0) { memcpy(out, res, n * sizeof *out); res_n = -1; }
  portEXIT_CRITICAL(&mux);
  return n;
}
void hal_radio_scan(int mode) {
  int was = cur_mode;
  if (mode == was) return;
  cur_mode = mode; enabled = mode != WT_SCAN_OFF;
  esp_timer_stop(scan_timer);                      /* fails harmlessly when it was not running */
  if (enabled) {
    esp_timer_start_periodic(scan_timer, mode == WT_SCAN_WALK ? SCAN_WALK_US : SCAN_SLOW_US);
    if (was == WT_SCAN_OFF) last_full = 0;         /* a new walk starts with a look at every channel */
    if (was == WT_SCAN_OFF || mode == WT_SCAN_WALK) start_scan(NULL);   /* started moving: look now, not in 10 s */
  } else { esp_wifi_scan_stop(); scanning = false; }
  /* Bluetooth scan (10 % duty) runs while walking or standing; off in minimum mode. */
  ble_scan_enable(mode == WT_SCAN_WALK || mode == WT_SCAN_STILL);
}
void radio_init(void) {
  ESP_ERROR_CHECK(esp_event_loop_create_default());
  wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
  ESP_ERROR_CHECK(esp_wifi_init(&cfg));
  ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_RAM));
  ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
  ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, WIFI_EVENT_SCAN_DONE, on_event, NULL));
  ESP_ERROR_CHECK(esp_wifi_start());
  ESP_ERROR_CHECK(esp_wifi_set_ps(WIFI_PS_MAX_MODEM));
  esp_timer_create_args_t ta = { .callback = start_scan, .name = "wscan" };
  ESP_ERROR_CHECK(esp_timer_create(&ta, &scan_timer));
}
