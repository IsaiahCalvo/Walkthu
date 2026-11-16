/* Sensor drivers: TDK ICM-42688-P (motion, its own FIFO), ST LIS2MDL (magnet, data-ready pin),
 * ST LPS22DF (pressure, its own FIFO). Register values from the makers' datasheets. */
#include <string.h>
#include "board.h"
#include "wt_hal.h"
#include "driver/gpio.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/semphr.h"

static const char *TAG = "sens";
static i2c_master_dev_handle_t imu, mag, baro;
static SemaphoreHandle_t mag_sem, lock;
static volatile bool on;

static esp_err_t wr(i2c_master_dev_handle_t d, uint8_t reg, uint8_t v) { uint8_t b[2] = {reg, v}; return i2c_master_transmit(d, b, 2, 20); }
static esp_err_t rd(i2c_master_dev_handle_t d, uint8_t reg, uint8_t *o, size_t n) { return i2c_master_transmit_receive(d, &reg, 1, o, n, 20); }
static i2c_master_dev_handle_t add(uint8_t addr) {
  i2c_device_config_t c = { .dev_addr_length = I2C_ADDR_BIT_LEN_7, .device_address = addr, .scl_speed_hz = 1000000 };
  i2c_master_dev_handle_t h; ESP_ERROR_CHECK(i2c_master_bus_add_device(g_i2c, &c, &h)); return h;
}

/* ---- ICM-42688-P @0x68 ---- */
#define ICM_DEVICE_CONFIG 0x11
#define ICM_INT_CONFIG    0x14
#define ICM_FIFO_CONFIG   0x16
#define ICM_FIFO_COUNTH   0x2E
#define ICM_FIFO_DATA     0x30
#define ICM_SIGNAL_RESET  0x4B
#define ICM_PWR_MGMT0     0x4E
#define ICM_GYRO_CONFIG0  0x4F
#define ICM_ACCEL_CONFIG0 0x50
#define ICM_FIFO_CONFIG1  0x5F
#define ICM_WHO_AM_I      0x75
static void imu_start(bool en) {
  if (!en) { wr(imu, ICM_PWR_MGMT0, 0x00); return; }
  wr(imu, ICM_DEVICE_CONFIG, 0x01); vTaskDelay(pdMS_TO_TICKS(2));    /* soft reset */
  wr(imu, ICM_INT_CONFIG, 0x03);         /* INT1 push-pull, active high */
  wr(imu, ICM_GYRO_CONFIG0, 0x27);       /* +-1000 dps, 200 Hz */
  wr(imu, ICM_ACCEL_CONFIG0, 0x27);      /* +-8 g, 200 Hz */
  wr(imu, ICM_FIFO_CONFIG1, 0x07);       /* accel + gyro + temp in FIFO (16-byte packets with timestamp) */
  wr(imu, ICM_FIFO_CONFIG, 0x40);        /* stream mode */
  wr(imu, ICM_SIGNAL_RESET, 0x02);       /* flush FIFO */
  wr(imu, ICM_PWR_MGMT0, 0x0F);          /* gyro + accel low-noise mode */
  vTaskDelay(pdMS_TO_TICKS(45));         /* gyro start-up */
}
static uint64_t imu_last_t; static uint16_t imu_last_ts; static bool imu_have_ts;
int hal_imu_read(wt_imu_t *out, int max, uint64_t *t0, uint32_t *period_us) {
  uint8_t c[2];
  xSemaphoreTake(lock, portMAX_DELAY);
  if (rd(imu, ICM_FIFO_COUNTH, c, 2) != ESP_OK) { xSemaphoreGive(lock); return 0; }
  uint64_t now = hal_time_us();
  int bytes = (c[0] << 8) | c[1], n = bytes / 16; if (n > max) n = max;
  static uint8_t buf[64 * 16];
  if (n > 0) rd(imu, ICM_FIFO_DATA, buf, n * 16);
  xSemaphoreGive(lock);
  int k = 0; uint32_t span = 0; uint16_t ts_first = 0, ts_prev = 0;
  for (int i = 0; i < n; i++) {
    uint8_t *p = buf + i * 16;
    if ((p[0] & 0x80) || (p[0] & 0x60) != 0x60) continue;   /* empty or not accel+gyro packet */
    out[k].ax = (int16_t)(p[1] << 8 | p[2]); out[k].ay = (int16_t)(p[3] << 8 | p[4]); out[k].az = (int16_t)(p[5] << 8 | p[6]);
    out[k].gx = (int16_t)(p[7] << 8 | p[8]); out[k].gy = (int16_t)(p[9] << 8 | p[10]); out[k].gz = (int16_t)(p[11] << 8 | p[12]);
    uint16_t ts = p[14] << 8 | p[15];                       /* 1 us sensor clock, wraps at 65 ms */
    if (k == 0) ts_first = ts; else span += (uint16_t)(ts - ts_prev);
    ts_prev = ts; k++;
  }
  if (k == 0) return 0;
  *period_us = k > 1 ? span / (k - 1) : 5000;
  if (*period_us < 4000 || *period_us > 6000) *period_us = 5000;
  /* last sample was taken at most one period before 'now'; anchor to the previous batch when continuous */
  uint64_t t_last = now - *period_us / 2;
  if (imu_have_ts) {
    uint64_t cont = imu_last_t + (uint16_t)(ts_first - imu_last_ts) + (uint64_t)span;
    if (cont + 2000 > t_last - 3000 && cont < t_last + 3000) t_last = cont;   /* keep a smooth timeline */
  }
  *t0 = t_last - (uint64_t)(k - 1) * *period_us;
  imu_last_t = t_last; imu_last_ts = ts_prev; imu_have_ts = true;
  return k;
}

/* ---- LIS2MDL @0x1E: no FIFO, so a task reads on data-ready into a ring ---- */
#define MAG_RING 64
static wt_mag_t mag_ring[MAG_RING]; static uint64_t mag_t[MAG_RING]; static volatile int mag_w, mag_r;
static void IRAM_ATTR mag_isr(void *a) { BaseType_t w = pdFALSE; xSemaphoreGiveFromISR(mag_sem, &w); if (w) portYIELD_FROM_ISR(); }
static void mag_task(void *a) {
  for (;;) {
    if (xSemaphoreTake(mag_sem, pdMS_TO_TICKS(50)) != pdTRUE && !on) continue;
    if (!on) continue;
    uint64_t t = hal_time_us(); uint8_t b[6];
    xSemaphoreTake(lock, portMAX_DELAY); esp_err_t e = rd(mag, 0x68, b, 6); xSemaphoreGive(lock);
    if (e != ESP_OK) continue;
    int nx = (mag_w + 1) % MAG_RING; if (nx == mag_r) continue;   /* full: drop newest */
    mag_ring[mag_w].x = (int16_t)(b[1] << 8 | b[0]); mag_ring[mag_w].y = (int16_t)(b[3] << 8 | b[2]); mag_ring[mag_w].z = (int16_t)(b[5] << 8 | b[4]);
    mag_t[mag_w] = t; mag_w = nx;
  }
}
int hal_mag_read(wt_mag_t *out, int max, uint64_t *t0, uint32_t *period_us) {
  int k = 0; uint64_t first = 0, last = 0;
  while (mag_r != mag_w && k < max) { if (!k) first = mag_t[mag_r]; last = mag_t[mag_r]; out[k++] = mag_ring[mag_r]; mag_r = (mag_r + 1) % MAG_RING; }
  *t0 = first; *period_us = k > 1 ? (uint32_t)((last - first) / (k - 1)) : 10000;
  return k;
}
static void mag_start(bool en) {
  if (!en) { wr(mag, 0x60, 0x03); return; }   /* idle */
  wr(mag, 0x60, 0x8C);   /* CFG_REG_A: temp compensation, 100 Hz, continuous */
  wr(mag, 0x61, 0x03);   /* CFG_REG_B: offset cancellation, low-pass */
  wr(mag, 0x62, 0x11);   /* CFG_REG_C: block data update, DRDY on pin */
}

/* ---- LPS22DF @0x5C ---- */
static int16_t baro_tc;
static void baro_start(bool en) {
  if (!en) { wr(baro, 0x10, 0x00); return; }
  wr(baro, 0x11, 0x04); vTaskDelay(pdMS_TO_TICKS(2));   /* CTRL_REG2 SWRESET */
  wr(baro, 0x11, 0x08);                                 /* block data update */
  wr(baro, 0x14, 0x00); wr(baro, 0x14, 0x02);           /* FIFO bypass, then continuous */
  wr(baro, 0x10, (0x4 << 3) | 0x3);                     /* 25 Hz, 32-sample averaging (low noise) */
}
static uint64_t baro_next_t;
int hal_baro_read(wt_baro_t *out, int max, uint64_t *t0, uint32_t *period_us) {
  uint8_t lvl, b[3], t[2];
  xSemaphoreTake(lock, portMAX_DELAY);
  if (rd(baro, 0x25, &lvl, 1) != ESP_OK) { xSemaphoreGive(lock); return 0; }
  uint64_t now = hal_time_us();
  int n = lvl < max ? lvl : max;
  for (int i = 0; i < n; i++) { rd(baro, 0x78, b, 3); out[i].p_raw = b[0] | b[1] << 8 | b[2] << 16; }
  if (n && rd(baro, 0x2B, t, 2) == ESP_OK) baro_tc = (int16_t)(t[1] << 8 | t[0]);
  xSemaphoreGive(lock);
  for (int i = 0; i < n; i++) out[i].t_centi = baro_tc;
  *period_us = 40000;
  uint64_t est = now - 20000 - (uint64_t)(n - 1) * 40000;
  *t0 = (baro_next_t && est + 30000 > baro_next_t && est < baro_next_t + 30000) ? baro_next_t : est;
  baro_next_t = *t0 + (uint64_t)n * 40000;
  return n;
}

void hal_sensors_enable(bool en) {
  xSemaphoreTake(lock, portMAX_DELAY);
  on = en; imu_have_ts = false; baro_next_t = 0; mag_r = mag_w;
  imu_start(en); mag_start(en); baro_start(en);
  xSemaphoreGive(lock);
}

void sensors_init(void) {
  lock = xSemaphoreCreateMutex(); mag_sem = xSemaphoreCreateBinary();
  imu = add(0x68); mag = add(0x1E); baro = add(0x5C);
  uint8_t id;
  if (rd(imu, ICM_WHO_AM_I, &id, 1) != ESP_OK || id != 0x47) ESP_LOGE(TAG, "ICM-42688-P missing (0x%02x)", id);
  if (rd(mag, 0x4F, &id, 1) != ESP_OK || id != 0x40) ESP_LOGE(TAG, "LIS2MDL missing (0x%02x)", id);
  if (rd(baro, 0x0F, &id, 1) != ESP_OK || id != 0xB4) ESP_LOGE(TAG, "LPS22DF missing (0x%02x)", id);
  gpio_config_t g = { .pin_bit_mask = 1ULL << PIN_MAG_DRDY, .mode = GPIO_MODE_INPUT, .intr_type = GPIO_INTR_POSEDGE };
  gpio_config(&g); gpio_install_isr_service(0); gpio_isr_handler_add(PIN_MAG_DRDY, mag_isr, NULL);
  xTaskCreate(mag_task, "mag", 3072, NULL, 7, NULL);
  imu_start(false); mag_start(false); baro_start(false);
}
