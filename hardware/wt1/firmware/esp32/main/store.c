/* Raw access to the 14 MB "backlog" flash partition. The record format, and finding the read and
 * write positions again after a reset, live in core/wt_store.c (tested on a computer). */
#include "board.h"
#include "wt_hal.h"
#include "wt_store.h"
#include "esp_partition.h"

static const esp_partition_t *part;

void store_init(void) { part = esp_partition_find_first(ESP_PARTITION_TYPE_DATA, 0x40, "backlog"); }
uint32_t hal_flash_sectors(void) { return part ? part->size / WT_STORE_SECTOR : 0; }
bool hal_flash_read(uint32_t addr, uint8_t *out, uint32_t len) {
  return part && esp_partition_read_raw(part, addr, out, len) == ESP_OK;
}
bool hal_flash_write(uint32_t addr, const uint8_t *data, uint32_t len) {
  return part && esp_partition_write_raw(part, addr, data, len) == ESP_OK;
}
bool hal_flash_erase(uint32_t sector) {
  return part && esp_partition_erase_range(part, sector * WT_STORE_SECTOR, WT_STORE_SECTOR) == ESP_OK;
}
