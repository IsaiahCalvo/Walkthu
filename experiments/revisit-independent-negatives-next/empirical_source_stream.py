# SPDX-License-Identifier: MIT
"""Bounded opaque ZIP-member streaming. No sensor/reference parser lives here."""
import hashlib
import struct
import zlib

INPUT_CHUNK = 32768
OUTPUT_CHUNK = 65536


def local_header(data, member):
    if len(data) != 30:
        raise ValueError('exact30B local header required')
    signature, _, flags, method, _, _, crc, compressed, expanded, name, extra = struct.unpack('<4s5H3I2H', data)
    if (signature != b'PK\x03\x04' or flags != 0 or flags != member['flags'] or method != 8
            or crc != member['crc32'] or compressed != member['compressed']
            or expanded != member['uncompressed'] or name > 512 or extra > 4096):
        raise ValueError('sealed ZIP directory/local header mismatch')
    return name, extra


def stream_member(response, compressed_sink, expanded_sink, member, guard):
    """Exactly declared compressed bytes -> bounded expanded chunks + EOF/CRC.

    This verifies only one member, not the archive/publisher MD5. Failure leaves
    caller-owned partial files intact; this function never retries or cleans up.
    """
    remaining = member['compressed']
    decoder = zlib.decompressobj(-15)
    chash, ehash = hashlib.sha256(), hashlib.sha256()
    crc, size = 0, 0
    while remaining:
        block = response.read(min(INPUT_CHUNK, remaining))
        if not block:
            raise ValueError('short compressed member')
        if len(block) > min(INPUT_CHUNK, remaining):
            raise ValueError('transport exceeded read cap')
        remaining -= len(block)
        compressed_sink.write(block)
        chash.update(block)
        pending, drain = block, False
        while pending or drain:
            before = len(pending)
            cap = min(OUTPUT_CHUNK, member['uncompressed'] - size + 1)
            out = decoder.decompress(pending, cap)
            pending = decoder.unconsumed_tail
            if decoder.unused_data:
                raise ValueError('unexpected bytes beyond one deflate stream')
            if out:
                size += len(out)
                if size > member['uncompressed']:
                    raise ValueError('expanded member exceeded sealed length')
                expanded_sink.write(out)
                ehash.update(out)
                crc = zlib.crc32(out, crc)
            drain = not pending and len(out) == cap and not decoder.eof
            if not out and len(pending) == before and pending:
                raise ValueError('deflate made no bounded progress')
            guard()
        if decoder.eof and remaining:
            raise ValueError('deflate EOF before sealed compressed length')
    if not decoder.eof or decoder.unused_data or decoder.unconsumed_tail:
        raise ValueError('complete-member EOF not established')
    if size != member['uncompressed'] or crc != member['crc32']:
        raise ValueError('complete-member length/CRC mismatch')
    return {'compressed_bytes': member['compressed'], 'expanded_bytes': size,
            'compressed_observed_sha256': chash.hexdigest(),
            'expanded_observed_sha256': ehash.hexdigest(), 'crc32_verified': True,
            'deflate_eof_verified': True, 'whole_archive_hash_validated': False,
            'content_scope': 'opaque bytes only; no sensor/reference fields parsed'}
