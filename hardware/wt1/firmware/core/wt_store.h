/* Backlog store: messages kept in flash until the app has them. Survives resets and power cuts.
 * Runs on the raw flash calls in wt_hal.h, so the same code is tested on a computer.
 *
 * Flash layout. The area is a ring of 4096-byte sectors.
 *   Sector: 16-byte header, then records, never split across sectors.
 *     u32 magic "WTS1" | u32 generation (+1 for each sector opened) | u16 crc16 of those 8 bytes
 *     | u8 done (0xFF = may hold unsent records, 0x00 = everything in it was delivered) | 5 x 0xFF
 *   Record: 10-byte header, then the message.
 *     u16 magic 0x5AA5 | u16 len | u16 msg_seq | u16 crc16 of len, msg_seq and the message
 *     | u8 state (0xFF = keep, 0x00 = delivered) | u8 0xFF
 * Nothing but flash holds the read and write positions: start-up finds them again by reading the
 * sector headers (newest generation = write sector, oldest not-done sector = read sector). */
#pragma once
#include <stdint.h>
#include <stdbool.h>

#define WT_STORE_SECTOR   4096u
#define WT_STORE_MAX_REC  1024

typedef struct { uint32_t corrupt, io_errors, recovered_bytes; } wt_store_stats_t;
extern wt_store_stats_t wt_store_stats;

void wt_store_init(void);                                    /* find the read and write positions again */
bool wt_store_push(uint16_t seq, const uint8_t *msg, int len);   /* false: full, or flash failed */
/* The oldest record not yet handed to the radio. Returns its length, 0 if there is none. */
int wt_store_next(uint8_t *out, int max, uint16_t *seq);
void wt_store_sent(void);            /* the record wt_store_next() gave is with the radio now */
void wt_store_release(void);         /* forget every sent record (app that does not acknowledge) */
bool wt_store_ack(uint16_t seq);     /* forget sent records up to and including msg_seq; false: not found */
void wt_store_rewind(void);          /* link lost: sent but not released records will be sent again */
uint32_t wt_store_used(void);        /* flash bytes held (0 = nothing kept) */
uint32_t wt_store_unsent(void);      /* flash bytes not yet handed to the radio */
uint32_t wt_store_free(void);
bool wt_store_last_seq(uint16_t *seq);   /* msg_seq of the newest record found at start-up */
uint16_t wt_crc16(const uint8_t *d, int n, uint16_t crc);    /* CRC-16/CCITT-FALSE, start value 0xFFFF */
