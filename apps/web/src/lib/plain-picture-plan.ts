import { heicPhotoToJpeg, holdPicture, isHeicPhoto, openPicture } from "./heic-photo";
import { pictureByContent } from "./picture-kind";
import { photoWithoutLocation } from "./photo-location";
import { pictureProblem } from "./plan-file-words";

/** Higher than a Node photo's: people zoom in on a plan. */
const PLAN_JPEG_QUALITY = 0.92;
const PICTURE_NAME = /\.(png|jpe?g|heic|heif|webp)$/i;

/**
 * A picked plan, in a kind every app can draw. A HEIC photo is stored as a
 * JPEG and a WebP picture as a PNG: Plot, Survey and the PDF writers can't
 * read either, so the page and its Nodes went missing when the walk was sent.
 */
export async function plainPicturePlan(picked: File): Promise<{ file: File } | { error: string }> {
  if (!picked.size) return { file: picked };
  try {
    const file = PICTURE_NAME.test(picked.name) ? await pictureByContent(await holdPicture(picked)) : picked;
    const webp = /\.webp$/i.test(file.name);
    if (!webp && !isHeicPhoto(file)) {
      // The page draws a picture this way: one that fails here opens blank.
      if (PICTURE_NAME.test(file.name) && typeof createImageBitmap === "function") (await openPicture(file)).close();
      // Where the photo was taken is the person's, not the plan's: it went on into exports and share links.
      return { file: PICTURE_NAME.test(file.name) ? await photoWithoutLocation(file) : file };
    }
    return { file: webp ? await webpToPng(file) : await heicPhotoToJpeg(file, PLAN_JPEG_QUALITY) };
  } catch (error) {
    console.warn("[plan-picture] could not be read", error);
    return { error: pictureProblem(error) };
  }
}

async function webpToPng(file: File): Promise<File> {
  const picture = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = picture.width;
  canvas.height = picture.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");
  ctx.drawImage(picture, 0, 0);
  picture.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((made) => (made ? resolve(made) : reject(new Error("toBlob failed"))), "image/png"),
  );
  return new File([blob], file.name.replace(/\.webp$/i, ".png"), { type: "image/png" });
}
