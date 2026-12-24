// @vitest-environment node
import { strFromU8, unzipSync } from "fflate";
import { expect, it } from "vitest";
import { buildPowerPoint, photoSlideImage } from "./pptx-export";

const jpeg = Uint8Array.from(atob("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAeACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDn6KKK8k/QAooooAKKKKACiiigAooooAKKKKAP/9k="), (char) => char.charCodeAt(0));

it("writes PowerPoint slide transforms, escaped text, and valid package relationships", async () => {
  const input = 'Room <A> & "B"\u0001';
  const bytes = await buildPowerPoint("Walk & talk", [], [
    { name: input, category: "Camera", plan: "Level 1", page: "2", notes: "Check <south> & east" },
  ]);
  const parts = unzipSync(bytes);
  const slide = strFromU8(parts["ppt/slides/slide1.xml"]);
  expect(slide).toMatch(/<p:grpSpPr><a:xfrm><a:off[^>]*\/><a:ext[^>]*\/><a:chOff[^>]*\/><a:chExt[^>]*\/><\/a:xfrm><\/p:grpSpPr>/);
  expect(slide).toContain("Room &lt;A&gt; &amp; &quot;B&quot;");
  expect(slide).toContain("Check &lt;south&gt; &amp; east");
  expect(slide).not.toContain("\u0001");
  expect(strFromU8(parts["docProps/core.xml"])).toContain("Walk &amp; talk");
  expect(strFromU8(parts["ppt/_rels/presentation.xml.rels"])).toContain('Target="slides/slide1.xml"');
  expect(strFromU8(parts["[Content_Types].xml"])).toContain('PartName="/ppt/slides/slide1.xml"');
});

it("gives each Node with photos a slide of them, and says what is left out (#844)", async () => {
  const photo = photoSlideImage({ jpeg, width: 40, height: 30 });
  expect(photo.data.startsWith("data:image/jpeg;base64,")).toBe(true);
  const bytes = await buildPowerPoint("Alpine", [], [
    { id: "a", name: "CAM1", category: "Camera", plan: "Alpine", page: "1", notes: "" },
    { id: "b", name: "SENS1", category: "", plan: "Alpine", page: "1", notes: "" },
  ], new Map([["a", [photo, photo]]]), new Map([["a", 1], ["b", 2]]));
  const parts = unzipSync(bytes);
  const slide = strFromU8(parts["ppt/slides/slide2.xml"]);
  expect(slide).toContain("CAM1 — Photos");
  expect(slide).toContain("1 more photo is not in this file.");
  // A Node whose photos all failed still says so.
  expect(strFromU8(parts["ppt/slides/slide3.xml"])).toContain("2 more photos are not in this file.");
  expect(parts["ppt/slides/slide4.xml"]).toBeUndefined();
  expect(Object.keys(parts).filter((name) => /^ppt\/media\/.+\.jpe?g$/.test(name))).toHaveLength(2);
});

// KAL-1005: 4 of a device's 12 photos were in the file.
it("puts every photo of a Node on slides that carry its name", async () => {
  const photo = photoSlideImage({ jpeg, width: 40, height: 30 });
  const bytes = await buildPowerPoint("Alpine", [], [
    { id: "a", name: "Door 1", category: "", plan: "Alpine", page: "1", notes: "" },
  ], new Map([["a", Array.from({ length: 9 }, () => photo)]]));
  const parts = unzipSync(bytes);
  const slides = [2, 3, 4].map((n) => strFromU8(parts[`ppt/slides/slide${n}.xml`]));
  expect(slides.map((slide) => slide.match(/<p:pic>/g)?.length)).toEqual([4, 4, 1]);
  expect(slides[0]).toContain("Door 1 — Photos");
  expect(slides[1]).toContain("Door 1, continued — Photos");
  expect(slides[2]).toContain("Door 1, continued — Photos");
  expect(parts["ppt/slides/slide5.xml"]).toBeUndefined();
});

// KAL-1005: the deck left out the walk's note and each Node's place.
it("carries the walk's note, each Node's place, and the whole of a long note", async () => {
  const long = Array.from({ length: 60 }, (_, index) => `Step ${index + 1}.`).join("\n");
  const bytes = await buildPowerPoint("Alpine", [], [
    { id: "a", name: "Door 1", category: "Door", plan: "Alpine", page: "1", notes: "Check the lock",
      building: "Main", wing: "East", floor: "1", location: "Lobby" },
    { id: "b", name: "Door 2", category: "", plan: "Alpine", page: "1", notes: long },
  ], new Map(), new Map(), "Park at the back gate.");
  const parts = unzipSync(bytes);
  const slides = Object.keys(parts).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort()
    .map((name) => strFromU8(parts[name]!));
  expect(slides[0]).toContain("Alpine — Walk notes");
  expect(slides[0]).toContain("Park at the back gate.");
  expect(slides[1]).toContain("Main · East · 1 · Lobby");
  expect(slides[1]).toContain("Check the lock");
  const all = slides.join("");
  for (let step = 1; step <= 60; step += 1) expect(all.split(`Step ${step}.`)).toHaveLength(2);
  expect(all).toContain("Door 2, continued");
});
