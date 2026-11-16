/* Bluetooth LE: the WT-1 service (DATA, CONTROL, STATUS), advertising so the app can find it,
 * pairing (encrypted and bonded; iPad shows its own "Pair" prompt), and a passive scan of nearby
 * Bluetooth devices for positioning. */
#include <stdio.h>
#include <string.h>
#include "board.h"
#include "wt_hal.h"
#include "wt_core.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "nimble/nimble_port.h"
#include "nimble/nimble_port_freertos.h"
#include "host/ble_hs.h"
#include "host/util/util.h"
#include "services/gap/ble_svc_gap.h"
#include "services/gatt/ble_svc_gatt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

static const char *TAG = "ble";
QueueHandle_t g_ctrl_q;              /* CONTROL writes, handled by the main loop */
static uint16_t conn = BLE_HS_CONN_HANDLE_NONE, h_data, h_ctrl, h_status, mtu = 23;
/* sub_*: the app has turned notifications on for that characteristic (it wrote the CCCD). */
static volatile bool encrypted, sub_data, sub_ctrl, sub_status, mtu_known;
static volatile int64_t enc_at;
static uint8_t own_addr_type;
static char name[16];

/* 5754xxxx-7472-6163-6b65-722d77743101, little-endian byte order */
#define WT_UUID(x) BLE_UUID128_INIT(0x01,0x31,0x74,0x77,0x2d,0x72,0x65,0x6b,0x63,0x61,0x72,0x74,(x)&0xff,((x)>>8)&0xff,0x54,0x57)
static const ble_uuid128_t U_SVC = WT_UUID(0x0001), U_DATA = WT_UUID(0x0002), U_CTRL = WT_UUID(0x0003), U_STAT = WT_UUID(0x0004);

static int access_cb(uint16_t ch, uint16_t ah, struct ble_gatt_access_ctxt *ctx, void *arg) {
  if (ah == h_ctrl && ctx->op == BLE_GATT_ACCESS_OP_WRITE_CHR) {
    ctrl_msg_t m; uint16_t n = OS_MBUF_PKTLEN(ctx->om);
    if (n == 0 || n > sizeof m.d) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    if (ble_hs_mbuf_to_flat(ctx->om, m.d, sizeof m.d, &n) != 0) return BLE_ATT_ERR_UNLIKELY;
    m.len = (uint8_t)n;
    /* before pairing only "identify" (blink) is allowed, so a stranger can't start tracking */
    if (!encrypted && m.d[0] != WT_CMD_IDENTIFY) return BLE_ATT_ERR_INSUFFICIENT_AUTHEN;
    /* a full queue must fail the write, or the app believes a START or STOP that never happened */
    if (xQueueSend(g_ctrl_q, &m, 0) != pdTRUE) return BLE_ATT_ERR_INSUFFICIENT_RES;
    return 0;
  }
  if (ah == h_status && ctx->op == BLE_GATT_ACCESS_OP_READ_CHR) {
    uint8_t s[WT_STATUS_MAX]; int n = wt_core_status_payload(s);
    return os_mbuf_append(ctx->om, s, n) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
  }
  return BLE_ATT_ERR_UNLIKELY;
}

static const struct ble_gatt_svc_def svcs[] = {{
  .type = BLE_GATT_SVC_TYPE_PRIMARY, .uuid = &U_SVC.u,
  .characteristics = (struct ble_gatt_chr_def[]) {
    { .uuid = &U_DATA.u, .access_cb = access_cb, .flags = BLE_GATT_CHR_F_NOTIFY, .val_handle = &h_data },
    { .uuid = &U_CTRL.u, .access_cb = access_cb, .flags = BLE_GATT_CHR_F_WRITE | BLE_GATT_CHR_F_NOTIFY, .val_handle = &h_ctrl },
    { .uuid = &U_STAT.u, .access_cb = access_cb, .flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_READ_ENC | BLE_GATT_CHR_F_NOTIFY, .val_handle = &h_status },
    { 0 } } },
  { 0 }};

bool hal_ble_connected(void) { return conn != BLE_HS_CONN_HANDLE_NONE && encrypted; }
/* DATA may flow only when the app listens. ble_gatts_notify_custom() sends whether or not the
 * app subscribed, and the phone silently throws away what it did not ask for, so the core must
 * not treat "sent" as "received" before this is true. Also wait (at most 2 s) for the MTU
 * exchange, so the first messages are not cut into 16-byte pieces. */
bool hal_ble_subscribed(void) {
  return hal_ble_connected() && sub_data && (mtu_known || esp_timer_get_time() - enc_at > 2000000);
}
uint16_t hal_ble_mtu(void) { return mtu; }
int hal_ble_tx_room(void) {
  if (!hal_ble_connected()) return 0;
  /* A notification is copied into NimBLE buffer blocks; each block loses 16 bytes to its own header,
   * and the packet needs about 40 more for ATT, L2CAP, HCI and packet headers. Keep 12 blocks back
   * for incoming writes and the stack's own traffic. */
  int free_blocks = os_msys_num_free() - 12;
  int per = (mtu + 40 + (MYNEWT_VAL(MSYS_1_BLOCK_SIZE) - 16) - 1) / (MYNEWT_VAL(MSYS_1_BLOCK_SIZE) - 16);
  return free_blocks > 0 ? free_blocks / per : 0;
}
bool hal_ble_notify(int chr, const uint8_t *d, int len) {
  if (!hal_ble_connected()) return false;
  uint16_t h = chr == WT_CHR_DATA ? h_data : chr == WT_CHR_CONTROL ? h_ctrl : h_status;
  if (!(chr == WT_CHR_DATA ? sub_data : chr == WT_CHR_CONTROL ? sub_ctrl : sub_status)) return false;   /* nobody listening on it */
  struct os_mbuf *om = ble_hs_mbuf_from_flat(d, len);
  if (!om) return false;                                  /* out of buffers: radio is busy */
  return ble_gatts_notify_custom(conn, h, om) == 0;
}

static int gap_cb(struct ble_gap_event *e, void *arg);
static void advertise(void) {
  struct ble_hs_adv_fields f = {0}, r = {0};
  f.flags = BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP;
  f.name = (uint8_t *)name; f.name_len = strlen(name); f.name_is_complete = 1;
  /* battery from the core's last reading: the ADC belongs to the main loop, not to this task */
  uint8_t mfg[6] = {0xFF, 0xFF, WT_PROTO_VERSION, wt_batt_pct(wt_core_batt_mv()), (uint8_t)wt_core_state(), 0};
  f.mfg_data = mfg; f.mfg_data_len = sizeof mfg;
  ble_gap_adv_set_fields(&f);
  r.uuids128 = (ble_uuid128_t *)&U_SVC; r.num_uuids128 = 1; r.uuids128_is_complete = 1;
  ble_gap_adv_rsp_set_fields(&r);
  struct ble_gap_adv_params p = { .conn_mode = BLE_GAP_CONN_MODE_UND, .disc_mode = BLE_GAP_DISC_MODE_GEN,
                                  .itvl_min = BLE_GAP_ADV_ITVL_MS(400), .itvl_max = BLE_GAP_ADV_ITVL_MS(500) };
  ble_gap_adv_start(own_addr_type, NULL, BLE_HS_FOREVER, &p, gap_cb, NULL);
}

/* ---- passive scan of nearby Bluetooth devices ---- */
static wt_radio_t seen[64]; static int seen_n; static wt_radio_t out_res[64]; static volatile int out_n = -1;
static portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
static esp_timer_handle_t flush_t; static volatile bool scan_on;
static void flush(void *a) { portENTER_CRITICAL(&mux); memcpy(out_res, seen, seen_n * sizeof *seen); out_n = seen_n; seen_n = 0; portEXIT_CRITICAL(&mux); }
int hal_ble_scan_poll(wt_radio_t *o, int max) {
  portENTER_CRITICAL(&mux); int n = out_n; if (n > max) n = max; if (n >= 0) { memcpy(o, out_res, n * sizeof *o); out_n = -1; } portEXIT_CRITICAL(&mux);
  return n;
}
static void scan_start(void) {
  /* units of 0.625 ms: listen 30 ms of every 300 ms (10 % duty; the radio costs about 90 mA while it listens) */
  struct ble_gap_disc_params d = { .itvl = 480, .window = 48, .passive = 1, .filter_duplicates = 0 };
  ble_gap_disc(own_addr_type, BLE_HS_FOREVER, &d, gap_cb, NULL);
}
void ble_scan_enable(bool on) {
  if (on == scan_on) return;
  scan_on = on;
  if (on) { scan_start(); esp_timer_start_periodic(flush_t, 1000000); }
  else { ble_gap_disc_cancel(); esp_timer_stop(flush_t); portENTER_CRITICAL(&mux); seen_n = 0; out_n = -1; portEXIT_CRITICAL(&mux); }
}

static void link_reset(void) { encrypted = sub_data = sub_ctrl = sub_status = mtu_known = false; mtu = 23; }
static int gap_cb(struct ble_gap_event *e, void *arg) {
  switch (e->type) {
    case BLE_GAP_EVENT_CONNECT:
      if (e->connect.status == 0) {
        link_reset(); conn = e->connect.conn_handle;
        ble_gap_security_initiate(conn);                   /* bonded: re-encrypts silently; new: iPad asks "Pair?" */
        struct ble_gap_upd_params u = { .itvl_min = 12, .itvl_max = 24, .latency = 0, .supervision_timeout = 400 };
        ble_gap_update_params(conn, &u);                   /* 15-30 ms */
        ble_gap_set_prefered_le_phy(conn, BLE_GAP_LE_PHY_2M_MASK, BLE_GAP_LE_PHY_2M_MASK, 0);
      } else advertise();
      break;
    case BLE_GAP_EVENT_DISCONNECT:
      conn = BLE_HS_CONN_HANDLE_NONE; link_reset(); advertise(); break;
    case BLE_GAP_EVENT_ENC_CHANGE:
      enc_at = esp_timer_get_time();
      encrypted = e->enc_change.status == 0;
      if (!encrypted) ble_gap_terminate(e->enc_change.conn_handle, BLE_ERR_REM_USER_CONN_TERM);
      break;
    case BLE_GAP_EVENT_REPEAT_PAIRING: {                   /* phone forgot us: drop the old bond, pair again */
      struct ble_gap_conn_desc d; ble_gap_conn_find(e->repeat_pairing.conn_handle, &d);
      ble_store_util_delete_peer(&d.peer_id_addr);
      return BLE_GAP_REPEAT_PAIRING_RETRY; }
    case BLE_GAP_EVENT_MTU: mtu = e->mtu.value; mtu_known = true; break;
    case BLE_GAP_EVENT_SUBSCRIBE:
      /* Raised when the app writes a CCCD, and also when NimBLE restores a bonded phone's saved
       * subscriptions after re-encryption (reason BLE_GAP_SUBSCRIBE_REASON_RESTORE), so a
       * reconnecting app that does not write the CCCD again is still seen as listening. */
      if (e->subscribe.attr_handle == h_data) sub_data = e->subscribe.cur_notify;
      else if (e->subscribe.attr_handle == h_ctrl) sub_ctrl = e->subscribe.cur_notify;
      else if (e->subscribe.attr_handle == h_status) sub_status = e->subscribe.cur_notify;
      break;
    case BLE_GAP_EVENT_DISC: {
      portENTER_CRITICAL(&mux);
      int i; for (i = 0; i < seen_n; i++) if (!memcmp(seen[i].addr, e->disc.addr.val, 6)) break;
      if (i == seen_n && seen_n < 64) seen_n++;
      if (i < 64) { memcpy(seen[i].addr, e->disc.addr.val, 6); seen[i].rssi = e->disc.rssi; seen[i].ch = 0; }
      portEXIT_CRITICAL(&mux);
      break; }
    case BLE_GAP_EVENT_DISC_COMPLETE: if (scan_on) scan_start(); break;
    case BLE_GAP_EVENT_ADV_COMPLETE: if (conn == BLE_HS_CONN_HANDLE_NONE) advertise(); break;
  }
  return 0;
}

static void on_sync(void) {
  ble_hs_util_ensure_addr(0); ble_hs_id_infer_auto(0, &own_addr_type);
  uint8_t a[6]; ble_hs_id_copy_addr(own_addr_type, a, NULL);
  snprintf(name, sizeof name, "WT-1 %02X%02X", a[1], a[0]);
  ble_svc_gap_device_name_set(name);
  advertise();
  ESP_LOGI(TAG, "advertising as %s", name);
}
static void host_task(void *p) { nimble_port_run(); nimble_port_freertos_deinit(); }
void ble_store_config_init(void);
void ble_init(void) {
  g_ctrl_q = xQueueCreate(16, sizeof(ctrl_msg_t));
  ESP_ERROR_CHECK(nimble_port_init());
  ble_hs_cfg.sync_cb = on_sync;
  ble_hs_cfg.store_status_cb = ble_store_util_status_rr;
  ble_hs_cfg.sm_io_cap = BLE_SM_IO_CAP_NO_IO; ble_hs_cfg.sm_bonding = 1; ble_hs_cfg.sm_sc = 1; ble_hs_cfg.sm_mitm = 0;
  ble_hs_cfg.sm_our_key_dist = ble_hs_cfg.sm_their_key_dist = BLE_SM_PAIR_KEY_DIST_ENC | BLE_SM_PAIR_KEY_DIST_ID;
  ble_svc_gap_init(); ble_svc_gatt_init();
  ble_gatts_count_cfg(svcs); ble_gatts_add_svcs(svcs);
  ble_store_config_init();
  esp_timer_create_args_t ta = { .callback = flush, .name = "bscan" };
  esp_timer_create(&ta, &flush_t);
  nimble_port_freertos_init(host_task);
}
