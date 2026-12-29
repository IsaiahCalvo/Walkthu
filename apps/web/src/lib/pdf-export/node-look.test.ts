import { describe, expect, it, vi } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import { loadNodePictures, nodeLook, type NodeLook } from "./node-look";
import { mapFloorNodesToExportAnnotations } from "./node-snapshot";

const FLOOR = "00000000-0000-4000-8000-000000000002";
const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const record = (id: number, look: NodeLook) => ({
  id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
  walkthroughId: "00000000-0000-4000-8000-000000000001",
  floorId: FLOOR,
  pageIndex: 0,
  title: "Node",
  xPct: 0.2 * id,
  yPct: 0.5,
  categoryName: "Camera",
  color: "#0891b2",
  look,
  building: null,
  wing: null,
  floorLabel: null,
  location: null,
});

async function pins(looks: NodeLook[]) {
  const doc = await PDFDocument.create();
  doc.addPage([720, 720]);
  const bytes = (await bakeAnnotationsIntoPdf(
    await doc.save(),
    mapFloorNodesToExportAnnotations(looks.map((look, index) => record(index + 1, look)), FLOOR),
  )) as Uint8Array;
  const out = await PDFDocument.load(bytes);
  return (out.getPage(0).node.lookup(PDFName.of("Annots")) as PDFArray)
    .asArray()
    .map((ref) => out.context.lookup(ref) as PDFDict)
    .filter((dict) => dict.lookup(PDFName.of("Subtype"))?.toString() === "/Circle")
    .map((dict) => {
      const form = dict.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
      const pictures = form.dict.lookup(PDFName.of("Resources"), PDFDict).lookupMaybe(PDFName.of("XObject"), PDFDict);
      return {
        drawn: new TextDecoder().decode(decodePDFRawStream(form).decode()),
        picture: pictures?.get(PDFName.of("Picture"))?.toString(),
      };
    });
}

describe("a Node in an exported plan looks as it does on the page", () => {
  it("takes the Category's ring, fill, letters and letter colour", async () => {
    const look = nodeLook({ name: "Camera", color: "#ff0000", fill_color: "#0000ff", text_color: "#00ff00", glyph: "CA" });
    const [pin] = await pins([look]);
    expect(pin!.drawn).toContain("0 0 1 rg");
    expect(pin!.drawn).toContain("1 0 0 RG");
    expect(pin!.drawn).toContain("0 Tr 0 1 0 rg\n<4341> Tj");
  });

  it("falls back as the page does", () => {
    expect(nodeLook({ name: "alarm", color: "#0891b2", fill_color: undefined })).toMatchObject({ glyph: "a", fill: "#ffffff", ink: "#0891b2", outlined: false });
    expect(nodeLook({ name: "Door", color: "#0891b2", fill_color: null })).toMatchObject({ fill: null, ink: "#ffffff", outlined: true });
    expect(nodeLook({ name: "Door", color: null, fill_color: "#ffffff" })).toMatchObject({ ring: null });
    expect(nodeLook(null)).toMatchObject({ ring: "#E07A5E", fill: "#ffffff", glyph: "" });
  });

  it("draws the Category's picture once for all its Nodes, with and without the ring", async () => {
    const picture = { src: PIXEL, width: 2, height: 1, x: 0, y: 0, scale: 1 };
    const base = nodeLook({ name: "Door", color: "#ff0000" });
    const ringed = { ...base, picture: { ...picture, bare: false } };
    const drawn = await pins([ringed, ringed, { ...base, picture: { ...picture, bare: true } }]);
    expect(drawn.map(({ picture: ref }) => ref)).toEqual([drawn[0]!.picture, drawn[0]!.picture, drawn[0]!.picture]);
    expect(drawn[0]!.picture).toBeTruthy();
    expect(drawn[0]!.drawn).toContain("W n");
    expect(drawn[0]!.drawn).toContain("1 0 0 RG");
    expect(drawn[2]!.drawn).toContain("/Picture Do");
    expect(drawn[2]!.drawn).not.toContain("RG");
    // Letters belong to a Node with no picture.
    expect(drawn.some((pin) => pin.drawn.includes("Tj"))).toBe(false);
  });

  it("keeps the letters when the picture can't be read", async () => {
    const look = nodeLook({ name: "Door", color: "#ff0000", icon_storage_path: "a.png", iconSignedUrl: "https://x/a.png" });
    const good = nodeLook({ name: "Lock", icon_storage_path: "b.png", iconSignedUrl: "https://x/b.png" });
    const read = vi.fn(async (url: string) => {
      if (url.endsWith("a.png")) throw new Error("gone");
      return { src: PIXEL, width: 1, height: 1 };
    });
    await loadNodePictures([{ look }, { look }, { look: good }], new AbortController().signal, read);
    expect(read).toHaveBeenCalledTimes(2);
    expect(look.picture).toBeUndefined();
    expect(good.picture?.src).toBe(PIXEL);
    expect((await pins([look]))[0]!.drawn).toContain("<44> Tj");
  });
});
