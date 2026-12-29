import { describe, expect, it } from "vitest";
import { pictureByContent } from "./picture-kind";

const bytes = (...parts: (string | number[])[]) =>
  Uint8Array.from(parts.flatMap((part) => (typeof part === "string" ? [...part].map((c) => c.charCodeAt(0)) : part)));
const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0], "0000JFIF");
const PNG = bytes([0x89], "PNG\r\n", [0x1a, 0x0a]);

describe("a picture goes by its bytes, not its name", () => {
  it.each([
    ["IMG_1.HEIC", "image/heic", JPEG, "IMG_1.jpg", "image/jpeg"],
    ["shot.png", "image/png", JPEG, "shot.jpg", "image/jpeg"],
    ["shot.jpg", "image/jpeg", PNG, "shot.png", "image/png"],
    ["shot.jpg", "image/jpeg", bytes("RIFF0000WEBPVP8 "), "shot.webp", "image/webp"],
    ["shot.jpg", "image/jpeg", bytes([0, 0, 0, 24], "ftypheic", [0, 0, 0, 0], "mif1heic"), "shot.heic", "image/heic"],
    ["shot.jpg", "image/jpeg", bytes([0, 0, 0, 24], "ftypmif1", [0, 0, 0, 0], "mif1avif"), "shot.avif", "image/avif"],
    ["no-ending", "", PNG, "no-ending.png", "image/png"],
  ])("%s", async (name, type, content, newName, newType) => {
    const out = await pictureByContent(new File([content], name, { type }));
    expect([out.name, out.type, out.size]).toEqual([newName, newType, content.length]);
  });

  it("leaves a true name, and a file it does not know, as they are", async () => {
    for (const file of [
      new File([JPEG], "a.jpeg", { type: "image/jpeg" }),
      new File(["BMW parts list, second floor"], "a.png", { type: "image/png" }),
      new File([""], "a.png", { type: "image/png" }),
    ]) expect(await pictureByContent(file)).toBe(file);
  });
});
