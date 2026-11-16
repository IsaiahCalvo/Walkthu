/* WT-1 firmware entry: set up the board, then run the shared core every 10 ms. */
#include "board.h"
#include "wt_core.h"
#include "wt_hal.h"
#include "nvs_flash.h"
#include "esp_pm.h"
#include "esp_task_wdt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/queue.h"

extern QueueHandle_t g_ctrl_q;

void app_main(void) {
  esp_err_t e = nvs_flash_init();
  if (e == ESP_ERR_NVS_NO_FREE_PAGES || e == ESP_ERR_NVS_NEW_VERSION_FOUND) { nvs_flash_erase(); nvs_flash_init(); }
  esp_pm_config_t pm = { .max_freq_mhz = 160, .min_freq_mhz = 40, .light_sleep_enable = true };
  esp_pm_configure(&pm);
  /* The radio must be up before wt_core_init: the boot id comes from the hardware random number
   * generator, which is only random once Wi-Fi or Bluetooth is running. */
  board_init(); store_init(); sensors_init(); radio_init(); ble_init();
  wt_core_init();
  /* Watch this loop: if it hangs for 5 s the chip resets (CONFIG_ESP_TASK_WDT_PANIC), and the
   * core picks the walk up again. Added only now because start-up reads 3584 flash sector headers. */
  esp_task_wdt_add(NULL);
  TickType_t last = xTaskGetTickCount();
  for (;;) {
    ctrl_msg_t m;
    while (xQueueReceive(g_ctrl_q, &m, 0) == pdTRUE) wt_core_on_control(m.d, m.len);
    wt_core_tick();
    esp_task_wdt_reset();
    vTaskDelayUntil(&last, pdMS_TO_TICKS(10));
  }
}
