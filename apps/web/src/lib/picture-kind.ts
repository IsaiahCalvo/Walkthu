"use client";

// A picture's name often lies about what is in it: an iPhone sends a JPEG
// still called .HEIC, and a picture saved from the web may be a JPEG called
// .png. The browser goes by the name, and the server refuses a file whose
// bytes are something else. So the bytes decide, before the upload.

const ENDINGS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/heic": "heic",
  "image/bmp": "bmp",
};

function kindOf(head: Uint8Array): string | null {
  const text = (at: number, length: number) => String.fromCharCode(...head.subarray(at, at + length));
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  if (head[0] === 0x89 && text(1, 3) === "PNG") return "image/png";
  if (/^GIF8[79]a$/.test(text(0, 6))) return "image/gif";
  if (text(0, 4) === "RIFF" && text(8, 4) === "WEBP") return "image/webp";
  // "BM" alone could start any text: a real one also has two empty words here.
  if (text(0, 2) === "BM" && head.length >= 10 && !(head[6] || head[7] || head[8] || head[9])) return "image/bmp";
  if (text(4, 4) === "ftyp") {
    const brands = text(8, 24);
    if (/avi[fs]/.test(brands)) return "image/avif";
    if (/hei[cxms]|hev[cxms]|mif1|msf1/.test(brands)) return "image/heic";
  }
  return null;
}

/** The file with the type and the ending its bytes call for. */
export async function pictureByContent(file: File): Promise<File> {
  let kind: string | null = null;
  try {
    kind = kindOf(new Uint8Array(await file.slice(0, 32).arrayBuffer()));
  } catch {
    // Can't be read here: the server has the last word.
  }
  const said = (file.type || "").split(";")[0].trim().toLowerCase();
  if (!kind || kind === said || (kind === "image/heic" && said === "image/heif")) return file;
  const base = file.name.replace(/\.[^.]*$/, "") || "photo";
  return new File([file], `${base}.${ENDINGS[kind]}`, { type: kind, lastModified: file.lastModified });
}
