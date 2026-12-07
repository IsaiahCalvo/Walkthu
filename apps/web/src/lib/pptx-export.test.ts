// @vitest-environment node
import { strFromU8, unzipSync } from "fflate";
import { expect, it } from "vitest";
import { buildPowerPoint } from "./pptx-export";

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
