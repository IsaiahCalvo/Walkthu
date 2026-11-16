/* Backlog in the 14 MB "backlog" flash partition: a byte ring buffer. Data is erased 4 kB at a
 * time just ahead of the write point. Survives Bluetooth drops (not power loss: head/tail live in RAM). */
#include <string.h>
#include "board.h"
#include "wt_hal.h"
#include "esp_partition.h"

static const esp_partition_t *part;
static uint32_t cap, head, used, erased_to;   /* erased_to: bytes ahead of write pointer already erased */
#define SECT 4096

void store_init(void) {
  part = esp_partition_find_first(ESP_PARTITION_TYPE_DATA, 0x40, "backlog");
  cap = part ? part->size : 0; head = used = 0; erased_to = 0;
}
static void ensure_erased(uint32_t w, uint32_t len) {
  /* erase sectors covering [w, w+len) that are not erased yet */
  while (erased_to < len) {
    uint32_t a = ((w + erased_to) % cap) & ~(SECT - 1);
    esp_partition_erase_range(part, a, SECT);
    erased_to += SECT - ((w + erased_to) % SECT);
  }
}
bool hal_store_push(const uint8_t *d, int len) {
  if (!part || used + len > cap - 2 * SECT) return false;
  uint32_t w = (head + used) % cap;
  ensure_erased(w, len);
  uint32_t first = len < (int)(cap - w) ? (uint32_t)len : cap - w;
  esp_partition_write_raw(part, w, d, first);
  if (first < (uint32_t)len) esp_partition_write_raw(part, 0, d + first, len - first);
  used += len; erased_to -= len;
  return true;
}
int hal_store_peek(uint8_t *o, int max) {
  int n = used < (uint32_t)max ? (int)used : max;
  uint32_t first = n < (int)(cap - head) ? (uint32_t)n : cap - head;
  esp_partition_read_raw(part, head, o, first);
  if (first < (uint32_t)n) esp_partition_read_raw(part, 0, o + first, n - first);
  return n;
}
void hal_store_drop(int len) { head = (head + len) % cap; used -= len; }
uint32_t hal_store_used(void) { return used; }
uint32_t hal_store_free(void) { return part ? cap - 2 * SECT - used : 0; }
