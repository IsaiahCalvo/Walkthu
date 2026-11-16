/* Passive Wi-Fi scans (never joins a network) every 2.5 s while tracking. */
#include <string.h>
#include "board.h"
#include "wt_hal.h"
#include "esp_wifi.h"
#include "esp_event.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

static esp_timer_handle_t scan_timer;
static volatile bool enabled, scanning;
static wt_radio_t res[64]; static volatile int res_n = -1;
static portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;

static void start_scan(void *arg) {
  if (!enabled || scanning) return;
  wifi_scan_config_t c = { .show_hidden = true, .scan_type = WIFI_SCAN_TYPE_PASSIVE, .scan_time.passive = 60 };
  if (esp_wifi_scan_start(&c, false) == ESP_OK) scanning = true;
}
static void on_event(void *arg, esp_event_base_t base, int32_t id, void *data) {
  if (id != WIFI_EVENT_SCAN_DONE) return;
  scanning = false;
  uint16_t n = 64; static wifi_ap_record_t ap[64];
  if (esp_wifi_scan_get_ap_records(&n, ap) != ESP_OK) return;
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
extern void ble_scan_enable(bool on);
void hal_radio_scan_enable(bool on) {
  enabled = on;
  if (on) { esp_timer_start_periodic(scan_timer, 2500000); start_scan(NULL); }
  else { esp_timer_stop(scan_timer); esp_wifi_scan_stop(); }
  ble_scan_enable(on);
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
