// A photo from a phone carries where it was taken. That place is the person's,
// not the walk's, so it is taken out before the file is uploaded (Survey does
// the same). The bytes are edited in place: the picture is not re-encoded, and
// its size, colours and turn (orientation) stay as they were.

const GPS_POINTER_TAG = 0x8825;
const TYPE_SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

const text = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length));

/** Blanks the GPS block of one EXIF (TIFF) section. True when it had one. */
function blankTiffLocation(bytes: Uint8Array, start: number, end: number): boolean {
  if (end - start < 14) return false;
  const order = text(bytes, start, 2);
  if (order !== "II" && order !== "MM") return false;
  const little = order === "II";
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, end - start);
  const size = end - start;
  const directory = view.getUint32(4, little);
  if (directory + 2 > size) return false;
  const count = view.getUint16(directory, little);
  let found = false;
  for (let i = 0; i < count; i += 1) {
    const entry = directory + 2 + i * 12;
    if (entry + 12 > size) break;
    if (view.getUint16(entry, little) !== GPS_POINTER_TAG) continue;
    found = true;
    const gps = view.getUint32(entry + 8, little);
    if (gps + 2 > size) continue;
    const fields = view.getUint16(gps, little);
    for (let j = 0; j < fields; j += 1) {
      const field = gps + 2 + j * 12;
      if (field + 12 > size) break;
      const length = (TYPE_SIZES[view.getUint16(field + 2, little)] ?? 0) * view.getUint32(field + 4, little);
      const value = view.getUint32(field + 8, little);
      if (length > 4 && value + length <= size) bytes.fill(0, start + value, start + value + length);
      bytes.fill(0, start + field, start + field + 12);
    }
    // No fields left, so readers see an empty block.
    view.setUint16(gps, 0, little);
  }
  return found;
}

function withoutJpegLocation(bytes: Uint8Array): Uint8Array | null {
  const keep: Uint8Array[] = [bytes.subarray(0, 2)];
  let changed = false;
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];
    if (marker === 0xda || marker === 0xd9) break; // the picture itself
    const end = at + 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
    if (end > bytes.length || end < at + 4) return null;
    let dropped = false;
    if (marker === 0xe1) {
      if (text(bytes, at + 4, 6) === "Exif\0\0") {
        changed = blankTiffLocation(bytes, at + 10, end) || changed;
      } else if (text(bytes, at + 4, 20) === "http://ns.adobe.com/") {
        // XMP repeats the place as text. Nothing here reads XMP.
        dropped = true;
        changed = true;
      }
    }
    if (!dropped) keep.push(bytes.subarray(at, end));
    at = end;
  }
  if (!changed) return null;
  keep.push(bytes.subarray(at));
  return join(keep);
}

function withoutWebpLocation(bytes: Uint8Array): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let changed = false;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const kind = text(bytes, at, 4);
    const length = view.getUint32(at + 4, true);
    const body = at + 8;
    const end = Math.min(body + length, bytes.length);
    if (kind === "EXIF") {
      const tiff = text(bytes, body, 6) === "Exif\0\0" ? body + 6 : body;
      changed = blankTiffLocation(bytes, tiff, end) || changed;
    } else if (kind === "XMP ") {
      bytes.fill(0x20, body, end);
      changed = true;
    }
    at = body + length + (length % 2);
  }
  return changed ? bytes : null;
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** The bytes without a place, or null when there was none to take out. */
export function stripPhotoLocation(source: Uint8Array): Uint8Array | null {
  const bytes = source.slice();
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) return withoutJpegLocation(bytes);
  if (bytes.length > 16 && text(bytes, 0, 4) === "RIFF" && text(bytes, 8, 4) === "WEBP") {
    return withoutWebpLocation(bytes);
  }
  return null;
}

export async function photoWithoutLocation(file: File): Promise<File> {
  const cleaned = stripPhotoLocation(new Uint8Array(await file.arrayBuffer()));
  if (!cleaned) return file;
  return new File([cleaned as BlobPart], file.name, { type: file.type, lastModified: file.lastModified });
}
