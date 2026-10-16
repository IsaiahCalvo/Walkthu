"""Derive a synthetic 32x24 HEIC from the existing authored public PNG.
No downloaded imagery. Stdlib wraps the cached encoder's exact hvcC/mdat bytes.
"""
import hashlib, json, os, pathlib, struct, subprocess, sys, time

def box(kind, payload):
    return struct.pack('>I4s', 8 + len(payload), kind) + payload

def full(kind, version, payload):
    return box(kind, bytes([version, 0, 0, 0]) + payload)

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

source, destination, scratch = map(pathlib.Path, sys.argv[1:])
scratch.mkdir(parents=True, exist_ok=True)
mp4 = scratch / 'single-frame.mp4'
argv = ['/usr/bin/ffmpeg', '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
        '-threads', '1', '-i', str(source), '-frames:v', '1', '-vf', 'scale=32:24:flags=area',
        '-filter_threads', '1', '-c:v', 'libx265', '-threads', '1', '-preset', 'ultrafast',
        '-x265-params', 'pools=none:frame-threads=1:wpp=0:log-level=error',
        '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1', '-fs', '1048576', str(mp4)]
start = time.monotonic()
subprocess.run(argv, check=True, timeout=25)
data = mp4.read_bytes()
pos = data.index(b'hvcC') - 4
hvcc = data[pos:pos + struct.unpack('>I', data[pos:pos+4])[0]]
pos = 0
while pos < len(data):
    size, kind = struct.unpack('>I4s', data[pos:pos+8])
    if size < 8: raise ValueError('unsupported MP4 box')
    if kind == b'mdat':
        sample = data[pos+8:pos+size]
        break
    pos += size
else: raise ValueError('missing coded image')
ftyp = box(b'ftyp', b'heic' + struct.pack('>I', 0) + b'mif1heic')
hdlr = full(b'hdlr', 0, bytes(4) + b'pict' + bytes(12) + b'\0')
pitm = full(b'pitm', 0, struct.pack('>H', 1))
infe = full(b'infe', 2, struct.pack('>HH', 1, 0) + b'hvc1image\0')
iinf = full(b'iinf', 0, struct.pack('>H', 1) + infe)
ipco = box(b'ipco', hvcc + full(b'ispe', 0, struct.pack('>II', 32, 24)) + full(b'pixi', 0, b'\3\10\10\10'))
ipma = full(b'ipma', 0, struct.pack('>IHB', 1, 1, 3) + bytes([0x81, 0x82, 3]))
iprp = box(b'iprp', ipco + ipma)
def metadata(offset):
    iloc = full(b'iloc', 0, b'\x44\0' + struct.pack('>HHHHII', 1, 1, 0, 1, offset, len(sample)))
    return full(b'meta', 0, hdlr + pitm + iloc + iinf + iprp)
meta = metadata(0)
result = ftyp + metadata(len(ftyp) + len(meta) + 8) + box(b'mdat', sample)
if len(result) > 1048576: raise ValueError('fixture output cap')
destination.write_bytes(result)
print(json.dumps({'argv': argv, 'input_sha256': sha(source), 'output_sha256': sha(destination),
                  'output_bytes': len(result), 'prefix_hex': result[:32].hex(),
                  'elapsed_s': time.monotonic()-start, 'dimensions': [32,24]}))
