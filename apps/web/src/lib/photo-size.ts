"use client";

import type { UserPreferences } from "@/lib/user-preferences";

// A phone photo is 1 to 5 MB, and a Node shows it 56 or 80 px wide. One with
// a side longer than Survey's limit goes up at that limit, as in Survey
// (surveyMediaService.js, photoMaxEdge), so every place that shows it loads a
// far smaller file (#813). It is still sharp full screen.
export const PHOTO_MAX_EDGE = 2560;
/** Settings, Photo size, Smaller: Survey's own number (mediaQuality.js). */
export const PHOTO_SMALL_EDGE = 1600;
let maxEdge = PHOTO_MAX_EDGE;
/** Follows Settings, Photos and audio; read as each photo is added. */
export function setPhotoSize(size: UserPreferences["photoSize"]): void {
  maxEdge = size === "1200" ? PHOTO_SMALL_EDGE : PHOTO_MAX_EDGE;
}
const JPEG_QUALITY = 0.85; // same as Survey

const SHRINKABLE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** The file itself when it is small enough, or this device can't redraw it. */
export async function photoWithinLimit(file: File): Promise<File> {
  if (!SHRINKABLE_TYPES.has(file.type) || typeof createImageBitmap !== "function") return file;
  let image: ImageBitmap | null = null;
  try {
    image = await createImageBitmap(file, { imageOrientation: "from-image" });
    const longest = Math.max(image.width, image.height);
    if (longest <= maxEdge) return file;
    const scale = maxEdge / longest;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    // A JPEG has no see-through parts: they turn white, not black.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob || blob.size === 0 || blob.size >= file.size) return file;
    const name = `${file.name.replace(/\.[^.]+$/, "") || "photo"}.jpg`;
    return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
  } catch (error) {
    console.warn("[pin-media] photo:shrink-failed", error);
    return file;
  } finally {
    image?.close();
  }
}
