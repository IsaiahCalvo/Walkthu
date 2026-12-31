import { describe, expect, it } from "vitest";
import { mediaType } from "./import-kvjob";

// Every kind of photo and recording a Node takes must come back from a saved copy: a file with no
// type is refused by the upload, so the photo would be left out (KAL-1018).
describe("a saved copy's files keep their type", () => {
  it.each(["avif", "gif", "heic", "heif", "jpg", "jpeg", "png", "webp"])("a .%s photo", (ending) => {
    expect(mediaType(`media/one.${ending}`, "photo")).toMatch(/^image\//);
  });
  it.each(["mp3", "m4a", "mp4", "wav", "webm", "aac"])("a .%s recording", (ending) => {
    expect(mediaType(`media/one.${ending}`, "audio")).toMatch(/^audio\//);
  });
  it.each(["mp4", "mov", "webm", "m4v"])("a .%s video", (ending) => {
    expect(mediaType(`media/one.${ending}`, "video")).toMatch(/^video\//);
  });
});
