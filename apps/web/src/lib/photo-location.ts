/**
 * Where a phone took a photo is written in the file (EXIF). Walkthru never
 * reads it, and anyone given the file would get it, so it is blanked before
 * upload (#1060). The picture and its way up stay byte for byte.
 */
export async function withoutPhotoLocation(file: File): Promise<File> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const changed = isJpeg(bytes) ? blankJpeg(bytes) : isWebp(bytes) ? blankWebp(bytes) : false;
    return changed
      ? new File([bytes], file.name, { type: file.type, lastModified: file.lastModified })
      : file;
  } catch {
    // A file with a broken header still uploads as it is.
    return file;
  }
}

const TYPE_BYTES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
const GPS_IFD_TAG = 0x8825;

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8;
const isWebp = (bytes: Uint8Array) => ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP";

function blankJpeg(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let changed = false;
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]!;
    if (marker === 0xda || marker === 0xd9) break; // The picture itself starts here.
    const length = view.getUint16(at + 2);
    const start = at + 4;
    const end = at + 2 + length;
    if (marker === 0xe1) {
      if (ascii(bytes, start, 4) === "Exif") changed = blankTiff(bytes, start + 6, end) || changed;
      else changed = blankXmp(bytes, start, end) || changed;
    }
    at = end;
  }
  return changed;
}

function blankWebp(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let changed = false;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const name = ascii(bytes, at, 4);
    const length = view.getUint32(at + 4, true);
    const start = at + 8;
    if (name === "EXIF") {
      const tiff = ascii(bytes, start, 4) === "Exif" ? start + 6 : start;
      changed = blankTiff(bytes, tiff, start + length) || changed;
    } else if (name === "XMP ") {
      changed = blankXmp(bytes, start, start + length) || changed;
    }
    at = start + length + (length % 2);
  }
  return changed;
}

/** Zeroes the GPS list the first directory points to, values included. */
function blankTiff(bytes: Uint8Array, start: number, end: number): boolean {
  const tiff = new DataView(bytes.buffer, bytes.byteOffset + start, Math.min(end, bytes.length) - start);
  const little = tiff.getUint16(0) === 0x4949;
  const first = tiff.getUint32(4, little);
  const entries = tiff.getUint16(first, little);
  for (let i = 0; i < entries; i += 1) {
    const entry = first + 2 + i * 12;
    if (tiff.getUint16(entry, little) !== GPS_IFD_TAG) continue;
    const gps = tiff.getUint32(entry + 8, little);
    const count = tiff.getUint16(gps, little);
    for (let j = 0; j < count; j += 1) {
      const item = gps + 2 + j * 12;
      const size = (TYPE_BYTES[tiff.getUint16(item + 2, little)] ?? 0) * tiff.getUint32(item + 4, little);
      if (size > 4) {
        const value = start + tiff.getUint32(item + 8, little);
        bytes.fill(0, value, Math.min(value + size, end));
      }
    }
    bytes.fill(0, start + gps, Math.min(start + gps + 2 + count * 12, end));
    return true;
  }
  return false;
}

/** Editors copy the location into an XMP block too. Spaces keep its length. */
function blankXmp(bytes: Uint8Array, start: number, end: number): boolean {
  const text = new TextDecoder("latin1").decode(bytes.subarray(start, end));
  let changed = false;
  for (const match of text.matchAll(/exif:GPS\w+\s*(?:=\s*"[^"]*"|>[^<]*<\/exif:GPS\w+)/g)) {
    const value = match[0].search(/[">]/) + 1;
    const last = match[0].startsWith("exif") && match[0].endsWith('"') ? match[0].length - 1 : match[0].indexOf("<");
    bytes.fill(0x20, start + match.index + value, start + match.index + last);
    changed = true;
  }
  return changed;
}
