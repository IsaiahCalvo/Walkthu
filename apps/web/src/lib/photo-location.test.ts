import { describe, expect, it } from "vitest";
import { photoWithoutLocation, stripPhotoLocation } from "./photo-location";

// #1060: a photo added to a Node kept the GPS place the camera wrote in it.
// Both pictures are 8 by 6, turned (orientation 6), made by "TestCam", with a
// place in EXIF and again in XMP.
const JPEG =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/4QDARXhpZgAATU0AKgAAAAgAAwEPAAIAAAAIAAAAMgESAAMAAAABAAYAAIglAAQAAAAB" +
  "AAAAOgAAAABUZXN0Q2FtAAAFAAEAAgAAAAJOAAAAAAIABQAAAAMAAAB8AAMAAgAAAAJXAAAAAAQABQAAAAMAAACUAB0AAgAA" +
  "AAsAAACsAAAAAAAAACUAAAABAAAALgAAAAEAAACUAAAABQAAAHoAAAABAAAAGQAAAAEAAAAxAAAABTIwMjY6MTI6MjIAAP/h" +
  "AGRodHRwOi8vbnMuYWRvYmUuY29tL3hhcC8xLjAvADx4OnhtcG1ldGE+PGV4aWY6R1BTTGF0aXR1ZGU+MzcsNDYuNDlOPC9l" +
  "eGlmOkdQU0xhdGl0dWRlPjwveDp4bXBtZXRhPv/bAEMADQkKCwoIDQsKCw4ODQ8TIBUTEhITJxweFyAuKTEwLiktLDM6Sj4z" +
  "NkY3LC1AV0FGTE5SU1IyPlphWlBgSlFST//bAEMBDg4OExETJhUVJk81LTVPT09PT09PT09PT09PT09PT09PT09PT09PT09P" +
  "T09PT09PT09PT09PT09PT09PT09PT//AABEIAAYACAMBIgACEQEDEQH/xAAfAAABBQEBAQEBAQAAAAAAAAAAAQIDBAUGBwgJ" +
  "Cgv/xAC1EAACAQMDAgQDBQUEBAAAAX0BAgMABBEFEiExQQYTUWEHInEUMoGRoQgjQrHBFVLR8CQzYnKCCQoWFxgZGiUmJygp" +
  "KjQ1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3" +
  "uLm6wsPExcbHyMnK0tPU1dbX2Nna4eLj5OXm5+jp6vHy8/T19vf4+fr/xAAfAQADAQEBAQEBAQEBAAAAAAAAAQIDBAUGBwgJ" +
  "Cgv/xAC1EQACAQIEBAMEBwUEBAABAncAAQIDEQQFITEGEkFRB2FxEyIygQgUQpGhscEJIzNS8BVictEKFiQ04SXxFxgZGiYn" +
  "KCkqNTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqCg4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1" +
  "tre4ubrCw8TFxsfIycrS09TV1tfY2dri4+Tl5ufo6ery8/T19vf4+fr/2gAMAwEAAhEDEQA/AKtFFFeQfSH/2Q==";
const WEBP =
  "UklGRlYBAABXRUJQVlA4WAoAAAAMAAAABwAABQAAVlA4ICoAAACQAQCdASoIAAYAAoBCJaACdLoAA5gA/uC5f+A3XxbeN/8z" +
  "R+k30m7mAABFWElGuAAAAE1NACoAAAAIAAMBDwACAAAACAAAADIBEgADAAAAAQAGAACIJQAEAAAAAQAAADoAAAAAVGVzdENh" +
  "bQAABQABAAIAAAACTgAAAAACAAUAAAADAAAAfAADAAIAAAACVwAAAAAEAAUAAAADAAAAlAAdAAIAAAALAAAArAAAAAAAAAAl" +
  "AAAAAQAAAC4AAAABAAAAlAAAAAUAAAB6AAAAAQAAABkAAAABAAAAMQAAAAUyMDI2OjEyOjIyAABYTVAgRQAAADx4OnhtcG1l" +
  "dGE+PGV4aWY6R1BTTGF0aXR1ZGU+MzcsNDYuNDlOPC9leGlmOkdQU0xhdGl0dWRlPjwveDp4bXBtZXRhPgA=";
const PLAIN_JPEG =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdB" +
  "RkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P" +
  "T09PT09PT09PT09PT0//wAARCAAGAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAA" +
  "AgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6" +
  "Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXG" +
  "x8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREA" +
  "AgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5" +
  "OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPE" +
  "xcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCrRRRXkH0h/9k=";

const bytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
const latin = (data: Uint8Array) => Array.from(data, (b) => String.fromCharCode(b)).join("");

/** Tag numbers of the first EXIF directory, and how many GPS fields it points to. */
function readExif(data: Uint8Array) {
  const raw = latin(data);
  const start = Math.max(raw.indexOf("MM\0*"), raw.indexOf("II*\0"));
  const little = raw[start] === "I";
  const view = new DataView(data.buffer, data.byteOffset + start);
  const at = view.getUint32(4, little);
  const tags = new Map<number, number>();
  for (let i = 0; i < view.getUint16(at, little); i += 1) {
    const entry = at + 2 + i * 12;
    tags.set(view.getUint16(entry, little), entry);
  }
  const gps = tags.get(0x8825);
  return {
    orientation: view.getUint16((tags.get(0x0112) ?? 0) + 8, little),
    gpsFields: gps === undefined ? 0 : view.getUint16(view.getUint32(gps + 8, little), little),
  };
}

describe("photo location", () => {
  it.each([
    ["JPEG", JPEG],
    ["WebP", WEBP],
  ])("takes the place out of a %s and keeps its turn and its picture", (_kind, base64) => {
    const before = bytes(base64);
    expect(readExif(before).gpsFields).toBeGreaterThan(0);
    expect(latin(before)).toContain("GPSLatitude");
    const after = stripPhotoLocation(before);
    if (!after) throw new Error("nothing was taken out");
    expect(readExif(after)).toEqual({ orientation: 6, gpsFields: 0 });
    expect(latin(after)).not.toContain("GPSLatitude");
    expect(latin(after)).not.toContain("2026:12:22");
    expect(latin(after)).toContain("TestCam");
    const picture = base64 === JPEG ? "\xff\xda" : "VP8 ";
    const pictureOf = (data: Uint8Array) => latin(data).slice(latin(data).indexOf(picture)).split("EXIF")[0];
    expect(pictureOf(after)).toBe(pictureOf(before));
  });

  it("leaves a photo with no place, and a file that is not a photo, as they are", async () => {
    expect(stripPhotoLocation(bytes(PLAIN_JPEG))).toBeNull();
    expect(stripPhotoLocation(new Uint8Array([1, 2, 3]))).toBeNull();
    const file = new File([bytes(PLAIN_JPEG)], "a.jpg", { type: "image/jpeg" });
    expect(await photoWithoutLocation(file)).toBe(file);
  });

  it("does not break on a JPEG that is cut short", () => {
    const whole = bytes(JPEG);
    for (let n = 0; n < whole.length; n += 7) expect(() => stripPhotoLocation(whole.slice(0, n))).not.toThrow();
  });

  it("keeps the file's name and type", async () => {
    const cleaned = await photoWithoutLocation(new File([bytes(JPEG)], "door.jpg", { type: "image/jpeg" }));
    expect([cleaned.name, cleaned.type]).toEqual(["door.jpg", "image/jpeg"]);
  });
});
