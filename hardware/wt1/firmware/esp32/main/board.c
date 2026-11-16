/* Board basics: I2C bus, buttons, lights, battery, USB power, microphone, sleep, clock. */
#include <string.h>
#include "board.h"
#include "wt_hal.h"
#include "driver/gpio.h"
#include "driver/i2s_std.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_adc/adc_cali.h"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_sleep.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/ringbuf.h"

i2c_master_bus_handle_t g_i2c;
static adc_oneshot_unit_handle_t adc;
static adc_cali_handle_t cali;
static i2s_chan_handle_t mic;
static RingbufHandle_t mic_ring;
static volatile bool mic_on;
static uint64_t mic_t0; static volatile uint64_t mic_samples_total, mic_samples_read;

uint64_t hal_time_us(void) { return (uint64_t)esp_timer_get_time(); }

static void mic_task(void *arg) {
  static int32_t raw[256]; static int16_t pcm[256];
  for (;;) {
    if (!mic_on) { vTaskDelay(pdMS_TO_TICKS(20)); continue; }
    size_t got = 0;
    if (i2s_channel_read(mic, raw, sizeof raw, &got, pdMS_TO_TICKS(100)) != ESP_OK) continue;
    int n = got / 4;
    for (int i = 0; i < n; i++) {               /* 24-bit left-justified in 32 -> 16-bit, +12 dB */
      int32_t v = raw[i] >> 14;
      pcm[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
    }
    if (mic_samples_total == 0) mic_t0 = hal_time_us() - (uint64_t)n * 1000000 / 16000;
    if (xRingbufferSend(mic_ring, pcm, n * 2, 0) == pdTRUE) mic_samples_total += n;
  }
}

void board_init(void) {
  i2c_master_bus_config_t bc = { .i2c_port = 0, .sda_io_num = PIN_I2C_SDA, .scl_io_num = PIN_I2C_SCL,
    .clk_source = I2C_CLK_SRC_DEFAULT, .glitch_ignore_cnt = 7, .flags.enable_internal_pullup = false };
  ESP_ERROR_CHECK(i2c_new_master_bus(&bc, &g_i2c));

  gpio_config_t led = { .pin_bit_mask = (1ULL << PIN_LED_STATUS) | (1ULL << PIN_LED_B1) | (1ULL << PIN_LED_B2) | (1ULL << PIN_LED_B3),
                        .mode = GPIO_MODE_OUTPUT };
  gpio_config(&led);
  for (int w = 0; w < 4; w++) hal_led(w, false);
  gpio_config_t in = { .pin_bit_mask = (1ULL << PIN_BTN_MARK), .mode = GPIO_MODE_INPUT, .pull_up_en = GPIO_PULLUP_ENABLE };
  gpio_config(&in);
  gpio_config_t vb = { .pin_bit_mask = (1ULL << PIN_VBUS_SENSE), .mode = GPIO_MODE_INPUT };
  gpio_config(&vb);

  adc_oneshot_unit_init_cfg_t ac = { .unit_id = ADC_UNIT_1 };
  ESP_ERROR_CHECK(adc_oneshot_new_unit(&ac, &adc));
  adc_oneshot_chan_cfg_t cc = { .atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_DEFAULT };
  ESP_ERROR_CHECK(adc_oneshot_config_channel(adc, ADC_CHANNEL_0, &cc));
  adc_cali_curve_fitting_config_t cf = { .unit_id = ADC_UNIT_1, .chan = ADC_CHANNEL_0, .atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_DEFAULT };
  adc_cali_create_scheme_curve_fitting(&cf, &cali);

  i2s_chan_config_t chc = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  ESP_ERROR_CHECK(i2s_new_channel(&chc, NULL, &mic));
  i2s_std_config_t sc = {
    .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(16000),
    .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO),
    .gpio_cfg = { .mclk = I2S_GPIO_UNUSED, .bclk = PIN_I2S_SCK, .ws = PIN_I2S_WS, .dout = I2S_GPIO_UNUSED, .din = PIN_I2S_SD },
  };
  sc.slot_cfg.slot_mask = I2S_STD_SLOT_LEFT;     /* L/R pin tied low */
  ESP_ERROR_CHECK(i2s_channel_init_std_mode(mic, &sc));
  mic_ring = xRingbufferCreate(32 * 1024, RINGBUF_TYPE_BYTEBUF);
  xTaskCreate(mic_task, "mic", 4096, NULL, 6, NULL);
}

void hal_audio_enable(bool on) {
  if (on == mic_on) return;
  mic_on = on;
  if (on) { mic_samples_total = mic_samples_read = 0; i2s_channel_enable(mic); }
  else i2s_channel_disable(mic);
}
int hal_audio_read(int16_t *pcm, int max, uint64_t *t0) {
  size_t got = 0; int n = 0;
  while (n < max) {
    void *p = xRingbufferReceiveUpTo(mic_ring, &got, 0, (max - n) * 2);
    if (!p) break;
    memcpy(pcm + n, p, got); vRingbufferReturnItem(mic_ring, p); n += got / 2;
  }
  *t0 = mic_t0 + mic_samples_read * 1000000 / 16000;
  mic_samples_read += n;
  return n;
}

bool hal_button_down(void) { return gpio_get_level(PIN_BTN_MARK) == 0; }
void hal_led(int w, bool on) {
  static const int pins[4] = {PIN_LED_STATUS, PIN_LED_B1, PIN_LED_B2, PIN_LED_B3};
  gpio_set_level(pins[w], on ? 0 : 1);
}
uint16_t hal_batt_mv(void) {
  int sum = 0, mv = 0, raw;
  for (int i = 0; i < 8; i++) { adc_oneshot_read(adc, ADC_CHANNEL_0, &raw); adc_cali_raw_to_voltage(cali, raw, &mv); sum += mv; }
  return (uint16_t)(sum / 8 * 2);                 /* 1M/1M divider */
}
bool hal_charging(void) { return gpio_get_level(PIN_VBUS_SENSE) == 1 && hal_batt_mv() < 4150; }

void hal_deep_sleep(void) {
  for (int w = 0; w < 4; w++) hal_led(w, false);
  esp_sleep_enable_ext1_wakeup((1ULL << PIN_BTN_MARK), ESP_EXT1_WAKEUP_ANY_LOW);
  esp_sleep_enable_ext0_wakeup(PIN_VBUS_SENSE, 1);
  esp_deep_sleep_start();
}
