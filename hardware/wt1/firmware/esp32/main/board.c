/* Board basics: I2C bus, buttons, lights, battery, USB power, microphone, sleep, clock,
 * and the few bytes that survive a crash. */
#include <string.h>
#include "board.h"
#include "wt_hal.h"
#include "wt_proto.h"
#include "driver/gpio.h"
#include "driver/rtc_io.h"
#include "driver/i2s_std.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_adc/adc_cali.h"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_attr.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_sleep.h"
#include "esp_system.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/ringbuf.h"

static const char *TAG = "board";
i2c_master_bus_handle_t g_i2c;
static adc_oneshot_unit_handle_t adc;
static adc_cali_handle_t cali;
static bool cali_ok;
static uint16_t last_batt_mv;
static i2c_master_dev_handle_t gauge;   /* MAX17048 on v0.3 boards; NULL on v0.2 (battery read from the ADC divider) */
static i2s_chan_handle_t mic;
static RingbufHandle_t mic_ring;
static volatile bool mic_on, mic_overflow, mic_lost;

uint64_t hal_time_us(void) { return (uint64_t)esp_timer_get_time(); }

/* ---- microphone: every block carries its own time, so lost samples never shift later audio ---- */
#define MIC_BLOCK 256                        /* 16 ms at 16 kHz */
typedef struct { uint64_t t0; uint16_t n; int16_t pcm[MIC_BLOCK]; } mic_item_t;
static bool IRAM_ATTR mic_ovf_cb(i2s_chan_handle_t h, i2s_event_data_t *ev, void *user) { mic_overflow = true; return false; }
static void mic_task(void *arg) {
  static int32_t raw[MIC_BLOCK]; static mic_item_t it;
  uint64_t next_t = 0;
  for (;;) {
    if (!mic_on) { next_t = 0; vTaskDelay(pdMS_TO_TICKS(20)); continue; }
    size_t got = 0;
    if (i2s_channel_read(mic, raw, sizeof raw, &got, pdMS_TO_TICKS(100)) != ESP_OK) continue;
    int n = (int)(got / 4);
    if (n <= 0) continue;
    uint64_t dur = (uint64_t)n * 1000000 / 16000, meas = hal_time_us() - dur;
    for (int i = 0; i < n; i++) {               /* 24-bit left-justified in 32 -> 16-bit, +12 dB */
      int32_t v = raw[i] >> 14;
      it.pcm[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
    }
    /* Block time: follow the sample count for a smooth timeline, pulled gently toward the clock.
     * After an overflow in the I2S driver the count is wrong, so start again from the clock. */
    int64_t err = (int64_t)(meas - next_t);
    if (next_t == 0 || mic_overflow || err > 20000 || err < -20000) { if (next_t) mic_lost = true; mic_overflow = false; it.t0 = meas; }
    else it.t0 = next_t + err / 64;
    next_t = it.t0 + dur;
    it.n = (uint16_t)n;
    if (xRingbufferSend(mic_ring, &it, sizeof it, 0) != pdTRUE) mic_lost = true;   /* main loop too slow: this block is dropped, the next has its own time */
  }
}

void board_init(void) {
  /* After waking from deep sleep these two pads still belong to the low-power (RTC) pin controller. */
  rtc_gpio_deinit(PIN_BTN_MARK); rtc_gpio_deinit(PIN_VBUS_SENSE);

  i2c_master_bus_config_t bc = { .i2c_port = 0, .sda_io_num = PIN_I2C_SDA, .scl_io_num = PIN_I2C_SCL,
    .clk_source = I2C_CLK_SRC_DEFAULT, .glitch_ignore_cnt = 7, .flags.enable_internal_pullup = false };
  ESP_ERROR_CHECK(i2c_new_master_bus(&bc, &g_i2c));

  gpio_config_t led = { .pin_bit_mask = (1ULL << PIN_LED_STATUS) | (1ULL << PIN_LED_B1) | (1ULL << PIN_LED_B2) | (1ULL << PIN_LED_B3),
                        .mode = GPIO_MODE_OUTPUT };
  gpio_config(&led);
  for (int w = 0; w < 4; w++) hal_led(w, false);
  gpio_config_t in = { .pin_bit_mask = (1ULL << PIN_BTN_MARK), .mode = GPIO_MODE_INPUT, .pull_up_en = GPIO_PULLUP_ENABLE };
  gpio_config(&in);
  /* Charger PGOOD and CHG are open drain with 100k pull-ups on the board; the inside pull-ups only back them up. */
  gpio_config_t vb = { .pin_bit_mask = (1ULL << PIN_VBUS_SENSE) | (1ULL << PIN_CHG_N), .mode = GPIO_MODE_INPUT, .pull_up_en = GPIO_PULLUP_ENABLE };
  gpio_config(&vb);
  /* v0.3 has a fuel gauge; its answer to a probe tells the two boards apart. */
  if (i2c_master_probe(g_i2c, I2C_ADDR_GAUGE, 20) == ESP_OK) {
    i2c_device_config_t gc = { .dev_addr_length = I2C_ADDR_BIT_LEN_7, .device_address = I2C_ADDR_GAUGE, .scl_speed_hz = 400000 };
    if (i2c_master_bus_add_device(g_i2c, &gc, &gauge) != ESP_OK) gauge = NULL;
  }

  adc_oneshot_unit_init_cfg_t ac = { .unit_id = ADC_UNIT_1 };
  ESP_ERROR_CHECK(adc_oneshot_new_unit(&ac, &adc));
  adc_oneshot_chan_cfg_t cc = { .atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_DEFAULT };
  ESP_ERROR_CHECK(adc_oneshot_config_channel(adc, ADC_CHANNEL_0, &cc));
  adc_cali_curve_fitting_config_t cf = { .unit_id = ADC_UNIT_1, .chan = ADC_CHANNEL_0, .atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_DEFAULT };
  cali_ok = adc_cali_create_scheme_curve_fitting(&cf, &cali) == ESP_OK;
  if (!cali_ok) ESP_LOGE(TAG, "no ADC calibration: battery reading is a rough guess");

  i2s_chan_config_t chc = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  ESP_ERROR_CHECK(i2s_new_channel(&chc, NULL, &mic));
  i2s_std_config_t sc = {
    .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(16000),
    .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO),
    .gpio_cfg = { .mclk = I2S_GPIO_UNUSED, .bclk = PIN_I2S_SCK, .ws = PIN_I2S_WS, .dout = I2S_GPIO_UNUSED, .din = PIN_I2S_SD },
  };
  sc.slot_cfg.slot_mask = I2S_STD_SLOT_LEFT;     /* L/R pin tied low */
  ESP_ERROR_CHECK(i2s_channel_init_std_mode(mic, &sc));
  i2s_event_callbacks_t cbs = { .on_recv_q_ovf = mic_ovf_cb };
  i2s_channel_register_event_callback(mic, &cbs, NULL);   /* only allowed before the channel is enabled */
  mic_ring = xRingbufferCreate(64 * (sizeof(mic_item_t) + 8), RINGBUF_TYPE_NOSPLIT);   /* about 1 s of audio */
  xTaskCreate(mic_task, "mic", 4096, NULL, 6, NULL);
}

static mic_item_t *mic_held;                 /* a block taken from the ring but not yet given to the core */
void hal_audio_enable(bool on) {
  if (on == mic_on) return;
  if (on) {
    size_t sz;
    if (mic_held) { vRingbufferReturnItem(mic_ring, mic_held); mic_held = NULL; }
    for (void *p; (p = xRingbufferReceive(mic_ring, &sz, 0)) != NULL; ) vRingbufferReturnItem(mic_ring, p);   /* old audio */
    i2s_channel_enable(mic);
    mic_on = true;
  } else {
    mic_on = false;
    i2s_channel_disable(mic);                /* also stops the SCK and WS clocks, which puts the microphone to sleep */
  }
}
int hal_audio_read(int16_t *pcm, int max, uint64_t *t0) {
  int n = 0; uint64_t next = 0; size_t sz;
  for (;;) {
    if (!mic_held) mic_held = xRingbufferReceive(mic_ring, &sz, 0);
    if (!mic_held) break;
    int64_t gap = n ? (int64_t)(mic_held->t0 - next) : 0;
    /* stop before a block that does not follow on (samples were lost): it starts the next message, with its own time */
    if (n + mic_held->n > max || gap > 2000 || gap < -2000) break;
    if (!n) *t0 = mic_held->t0;
    memcpy(pcm + n, mic_held->pcm, mic_held->n * sizeof(int16_t));
    n += mic_held->n; next = mic_held->t0 + (uint64_t)mic_held->n * 1000000 / 16000;
    vRingbufferReturnItem(mic_ring, mic_held); mic_held = NULL;
  }
  return n;
}

bool hal_button_down(void) { return gpio_get_level(PIN_BTN_MARK) == 0; }
void hal_led(int w, bool on) {
  static const int pins[4] = {PIN_LED_STATUS, PIN_LED_B1, PIN_LED_B2, PIN_LED_B3};
  gpio_set_level(pins[w], on ? 0 : 1);
}
/* Battery in mV, 0 if it could not be read. Call from the main loop only (the ADC driver is not
 * shared safely); other tasks use wt_core_batt_mv(). */
uint16_t hal_batt_mv(void) {
  if (gauge) {
    /* MAX17048 VCELL (register 0x02): 16 bits, big-endian, 78.125 uV (5/64 mV) a step.
     * raw * 78125 would overflow 32 bits above about 4.29 V, so scale by 5/64. */
    uint8_t reg = 0x02, b[2];
    if (i2c_master_transmit_receive(gauge, &reg, 1, b, 2, 20) != ESP_OK) return 0;
    last_batt_mv = (uint16_t)(((uint32_t)b[0] << 8 | b[1]) * 5u / 64u);
    return last_batt_mv;
  }
  int sum = 0, got = 0;
  for (int i = 0; i < 8; i++) {
    int raw = 0, mv = 0;
    if (adc_oneshot_read(adc, ADC_CHANNEL_0, &raw) != ESP_OK) continue;
    if (!cali_ok || adc_cali_raw_to_voltage(cali, raw, &mv) != ESP_OK) mv = raw * 3100 / 4095;   /* uncalibrated: 12 dB range is about 3.1 V full scale */
    sum += mv; got++;
  }
  if (!got) return 0;
  last_batt_mv = (uint16_t)(sum / got * 2);       /* 1M/1M divider */
  return last_batt_mv;
}
/* MAX17048 SOC (register 0x04): high byte is whole percent, low byte 1/256 %. Main loop only, like hal_batt_mv. */
int hal_batt_soc(void) {
  if (!gauge) return -1;
  uint8_t reg = 0x04, b[2];
  if (i2c_master_transmit_receive(gauge, &reg, 1, b, 2, 20) != ESP_OK) return -1;
  int pct = b[0] + (b[1] >= 128);
  return pct > 100 ? 100 : pct;
}
/* v0.3: the charger's PGOOD pin pulls low while USB power is good. */
bool hal_usb_power(void) { return gpio_get_level(PIN_VBUS_SENSE) == 0; }
/* v0.3: the charger's CHG pin (behind D7) pulls low while it charges. */
bool hal_charging(void) { return hal_usb_power() && gpio_get_level(PIN_CHG_N) == 0; }

void hal_health(wt_health_t *h) {
  h->flags = g_sensor_faults | (gauge || cali_ok ? 0 : WT_HEALTH_ADC_UNCAL) | (mic_lost ? WT_HEALTH_AUDIO_LOST : 0);
  h->i2c_errors = g_i2c_errors; h->imu_overflows = g_imu_overflows;
}

/* ---- reset reason, random boot id, memory that survives a crash ---- */
uint8_t hal_reset_reason(void) {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON: return WT_RESET_POWER_ON;
    case ESP_RST_SW: case ESP_RST_USB: return WT_RESET_SOFTWARE;
    case ESP_RST_PANIC: case ESP_RST_CPU_LOCKUP: return WT_RESET_CRASH;
    case ESP_RST_INT_WDT: case ESP_RST_TASK_WDT: case ESP_RST_WDT: return WT_RESET_WATCHDOG;
    case ESP_RST_BROWNOUT: case ESP_RST_PWR_GLITCH: return WT_RESET_BROWNOUT;
    case ESP_RST_DEEPSLEEP: return WT_RESET_WOKE;
    default: return WT_RESET_OTHER;
  }
}
uint32_t hal_random32(void) { return esp_random(); }
/* RTC memory that start-up code leaves alone: kept over crash, watchdog and software resets and
 * deep sleep, random after a power cut. The core checks its own CRC before trusting it. */
static RTC_NOINIT_ATTR uint8_t keep_mem[16];
static RTC_NOINIT_ATTR uint8_t keep_len;
int hal_keep_load(uint8_t *out, int max) {
  int n = keep_len;
  if (n > (int)sizeof keep_mem || n > max) return 0;
  memcpy(out, keep_mem, n); return n;
}
void hal_keep_save(const uint8_t *data, int len) {
  if (len > (int)sizeof keep_mem) return;
  keep_len = 0; memcpy(keep_mem, data, len); keep_len = (uint8_t)len;
}

void hal_deep_sleep(int wake) {
  for (int w = 0; w < 4; w++) hal_led(w, false);
  esp_wifi_stop();                           /* Espressif: stop Wi-Fi before deep sleep */
  /* In deep sleep the wake pins are run by the RTC pin controller, and the pull-up set with
   * gpio_config() does not apply there. Without the RTC pull-up the button pin floats: random
   * wake-ups or none. The RTC peripherals must stay powered for the pull to hold. */
  esp_sleep_pd_config(ESP_PD_DOMAIN_RTC_PERIPH, ESP_PD_OPTION_ON);
  if (wake == WT_WAKE_ANY) {
    rtc_gpio_init(PIN_BTN_MARK);
    rtc_gpio_set_direction(PIN_BTN_MARK, RTC_GPIO_MODE_INPUT_ONLY);
    rtc_gpio_pulldown_dis(PIN_BTN_MARK); rtc_gpio_pullup_en(PIN_BTN_MARK);
    esp_sleep_enable_ext1_wakeup_io(1ULL << PIN_BTN_MARK, ESP_EXT1_WAKEUP_ANY_LOW);
  }
  /* USB power: PGOOD is open drain with a 100k pull-up and goes low when USB is plugged in. */
  rtc_gpio_init(PIN_VBUS_SENSE);
  rtc_gpio_set_direction(PIN_VBUS_SENSE, RTC_GPIO_MODE_INPUT_ONLY);
  rtc_gpio_pulldown_dis(PIN_VBUS_SENSE); rtc_gpio_pullup_en(PIN_VBUS_SENSE);
  esp_sleep_enable_ext0_wakeup(PIN_VBUS_SENSE, 0);
  esp_deep_sleep_start();
}
