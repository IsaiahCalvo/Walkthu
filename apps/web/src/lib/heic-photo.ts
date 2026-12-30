"use client";

import * as reader from "@/vendor/survey-viewer/src/utils/heicPhoto.js";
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

/**
 * Any picture this browser or Survey's shared reader can open, the right way
 * up. HEIC is read in a worker, so a 12-megapixel photo never holds the page
 * still. Rejects when neither can read it, or when its end is missing.
 */
export const openPicture = reader.decodePicture as (blob: Blob, options?: ImageBitmapOptions) => Promise<ImageBitmap>;

/** The picked photo, read once and held; rejects with `notHandedOver` when the phone gives no bytes. */
export const holdPicture = reader.holdPicture as (file: Blob) => Promise<File>;

/** Survey's words for a photo that is not whole, or null when it is. */
export async function brokenPhotoReason(file: File): Promise<string | null> {
  let broken = false;
  try {
    broken = reader.isCutOffPicture(new Uint8Array(await file.arrayBuffer())) as boolean;
  } catch {
    // Can't be read here at all: the upload answers for it.
  }
  return broken ? `“${file.name || "This photo"}” is not a picture, or the file is damaged.` : null;
}

/** The picture drawn on a canvas and written again as `type`. */
export async function redrawnPicture(blob: Blob, type: "image/jpeg" | "image/png", quality?: number): Promise<Blob> {
  const picture = await openPicture(blob, { imageOrientation: "from-image" });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = picture.width;
    canvas.height = picture.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");
    ctx.drawImage(picture, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((made) => (made ? resolve(made) : reject(new Error("toBlob failed"))), type, quality),
    );
  } finally {
    picture.close();
  }
}

export async function heicPhotoToJpeg(file: File, quality = JPEG_QUALITY): Promise<File> {
  return new File([await redrawnPicture(file, "image/jpeg", quality)], jpegNameFor(file.name), { type: "image/jpeg" });
}

async function bmpToJpeg(file: File): Promise<File> {
  return new File([await redrawnPicture(file, "image/jpeg", 0.85)], file.name.replace(/\.[^.]*$/, ".jpg"), { type: "image/jpeg" });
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
