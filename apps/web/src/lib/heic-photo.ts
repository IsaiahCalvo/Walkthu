"use client";

import { pictureByContent } from "./picture-kind";

// A Node photo is read by the web app, the phone, Plot and Survey. Chrome,
// Edge, Firefox and Plot can't draw HEIC, so an iPhone HEIC photo is turned
// into a JPEG before it is uploaded (#991). The phone already does this with
// expo-image-manipulator; this is the web upload's half.

const HEIC_TYPES = new Set(["image/heic", "image/heif"]);
const JPEG_QUALITY = 0.82; // same as the phone camera (takePictureAsync)

export function isHeicPhoto(file: File): boolean {
  const type = (file.type || "").split(";")[0].trim().toLowerCase();
  return HEIC_TYPES.has(type) || /\.(heic|heif)$/i.test(file.name);
}

export function jpegNameFor(fileName: string): string {
  const base = fileName.replace(/\.(heic|heif)$/i, "");
  return `${base || "photo"}.jpg`;
}

// heic-decode (libheif) applies the image's own rotation and mirror, so the
// JPEG keeps the photo's orientation.
export async function heicPhotoToJpeg(file: File, quality = JPEG_QUALITY): Promise<File> {
  const heicMod = await import("heic-decode");
  const decoded = await heicMod.default({
    buffer: new Uint8Array(await file.arrayBuffer()),
  });
  const canvas = document.createElement("canvas");
  canvas.width = decoded.width;
  canvas.height = decoded.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");
  const pixels = ctx.createImageData(decoded.width, decoded.height);
  pixels.data.set(decoded.data);
  ctx.putImageData(pixels, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob failed"))),
      "image/jpeg",
      quality,
    ),
  );
  return new File([blob], jpegNameFor(file.name), { type: "image/jpeg" });
}

async function bmpToJpeg(file: File): Promise<File> {
  const picture = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = picture.width;
    canvas.height = picture.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");
    ctx.drawImage(picture, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((made) => (made ? resolve(made) : reject(new Error("toBlob failed"))), "image/jpeg", 0.85),
    );
    return new File([blob], file.name.replace(/\.[^.]*$/, ".jpg"), { type: "image/jpeg" });
  } finally {
    picture.close();
  }
}

// Returns a file every app can draw, going by what is in it and not by its
// name. One that fails to decode is sent as it is: the server answers for it.
// A BMP, which no store takes, goes up as a JPEG, as in Survey.
export async function drawablePhoto(picked: File): Promise<File> {
  const file = await pictureByContent(picked);
  const bmp = file.type === "image/bmp";
  if (!bmp && !isHeicPhoto(file)) return file;
  try {
    return await (bmp ? bmpToJpeg(file) : heicPhotoToJpeg(file));
  } catch (error) {
    console.warn("[pin-media] photo:decode-failed", error);
    return file;
  }
}
