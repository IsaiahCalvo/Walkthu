idf_component_register(
  SRCS "main.c" "board.c" "sensors.c" "radio.c" "ble.c" "store.c" "../../core/wt_core.c" "../../core/wt_store.c" "../../core/wt_adpcm.c"
  INCLUDE_DIRS "." "../../core"
  REQUIRES driver esp_adc esp_wifi esp_event nvs_flash bt esp_partition esp_timer esp_pm esp_system esp_hw_support esp_rom)
