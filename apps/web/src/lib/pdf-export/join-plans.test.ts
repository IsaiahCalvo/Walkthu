import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRef, PDFStream, PDFString } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { joinPlanPdfs } from "./join-plans";

const N = PDFName.of.bind(PDFName);

/** A plan whose pages are told apart by their width. */
async function plan(widths: number[], add?: (doc: PDFDocument) => void) {
  const doc = await PDFDocument.create();
  widths.forEach((width) => doc.addPage([width, 100]));
  add?.(doc);
  return doc.save({ updateFieldAppearances: false });
}

const widths = (doc: PDFDocument) => doc.getPages().map((page) => page.getWidth());
const pageAt = (doc: PDFDocument, ref: unknown) => doc.getPages().findIndex((page) => page.ref === ref);

describe("joinPlanPdfs", () => {
  it("puts the plan pages in the walk's order and the notes pages last", async () => {
    const joined = await PDFDocument.load(await joinPlanPdfs([
      { bytes: await plan([101, 102, 901]), name: "A", positions: [0, 3] },
      { bytes: await plan([201, 202, 902]), name: "B", positions: [1, 2] },
    ]));
    expect(widths(joined)).toEqual([101, 201, 202, 102, 901, 902]);
  });

  it("keeps links on the pages themselves, by page or by name", async () => {
    const bytes = await plan([201, 202], (doc) => {
      const { context, catalog } = doc;
      const [first, second] = doc.getPages();
      catalog.set(N("Dests"), context.obj({ Notes: [second.ref, "Fit"] }));
      first.node.set(N("Annots"), context.obj([
        context.register(context.obj({ Type: "Annot", Subtype: "Link", P: first.ref, Dest: [second.ref, "Fit"] })),
        context.register(context.obj({ Type: "Annot", Subtype: "Link", P: first.ref, A: { S: "GoTo", D: PDFString.of("Notes") } })),
      ]));
    });
    const joined = await PDFDocument.load(await joinPlanPdfs([
      { bytes: await plan([101]), name: "A", positions: [0] },
      { bytes, name: "B", positions: [1, 2] },
    ]));
    expect(joined.context.enumerateIndirectObjects().filter(([, object]) => object instanceof PDFDict && object.get(N("Type")) === N("Page"))).toHaveLength(3);
    const links = joined.getPage(1).node.Annots()!;
    expect(pageAt(joined, links.lookup(0, PDFDict).get(N("P")))).toBe(1);
    expect(pageAt(joined, links.lookup(0, PDFDict).lookup(N("Dest"), PDFArray).get(0))).toBe(2);
    expect(pageAt(joined, links.lookup(1, PDFDict).lookup(N("A"), PDFDict).lookup(N("D"), PDFArray).get(0))).toBe(2);
  });

  it("keeps each plan's form fields apart, with what was typed", async () => {
    const form = (value: string) => plan([300], (doc) => {
      const field = doc.getForm().createTextField("name");
      field.addToPage(doc.getPage(0), { x: 10, y: 10, width: 100, height: 20 });
      field.setText(value);
    });
    const joined = await PDFDocument.load(await joinPlanPdfs([
      { bytes: await form("Ana"), name: "A", positions: [0] },
      { bytes: await form("Ben"), name: "B", positions: [1] },
    ]));
    expect(joined.getForm().getFields().map((field) => field.getName())).toEqual(["name", "name 2"]);
    expect(joined.getForm().getTextField("name").getText()).toBe("Ana");
    expect(joined.getForm().getTextField("name 2").getText()).toBe("Ben");
  });

  it("keeps a layer the drawing has switched off, off", async () => {
    const layered = await plan([300], ({ context, catalog }) => {
      const shown = context.register(context.obj({ Type: "OCG", Name: PDFString.of("Walls") }));
      const hidden = context.register(context.obj({ Type: "OCG", Name: PDFString.of("Pipes") }));
      catalog.set(N("OCProperties"), context.obj({ OCGs: [shown, hidden], D: { Order: [shown, hidden], OFF: [hidden] } }));
    });
    const joined = await PDFDocument.load(await joinPlanPdfs([
      { bytes: layered, name: "A", positions: [0] },
      { bytes: layered, name: "B", positions: [1] },
    ]));
    const layers = joined.catalog.lookup(N("OCProperties"), PDFDict);
    expect(layers.lookup(N("OCGs"), PDFArray).size()).toBe(4);
    const off = layers.lookup(N("D"), PDFDict).lookup(N("OFF"), PDFArray);
    expect(off.asArray().map((ref) => joined.context.lookup(ref as PDFRef, PDFDict).lookup(N("Name"), PDFString).decodeText())).toEqual(["Pipes", "Pipes"]);
  });

  it("folds a plan's bookmarks under its name", async () => {
    const marked = await plan([300, 301], ({ context, catalog }) => {
      const root = context.nextRef();
      const item = context.register(context.obj({ Title: PDFString.of("Details"), Parent: root }));
      context.assign(root, context.obj({ Type: "Outlines", First: item, Last: item, Count: 1 }));
      catalog.set(N("Outlines"), root);
    });
    const joined = await PDFDocument.load(await joinPlanPdfs([
      { bytes: await plan([100]), name: "A", positions: [0] },
      { bytes: marked, name: "Level 2", positions: [1, 2] },
    ]));
    const top = joined.catalog.lookup(N("Outlines"), PDFDict).lookup(N("First"), PDFDict);
    expect(top.lookup(N("Title"), PDFHexString).decodeText()).toBe("Level 2");
    expect(top.lookup(N("First"), PDFDict).lookup(N("Title"), PDFString).decodeText()).toBe("Details");
  });

  it("stores art the plans have in common once", async () => {
    const art = new Uint8Array(20_000).map((_, index) => (index * 7919) % 251);
    const sheet = (width: number) => plan([width], (doc) => {
      const { context } = doc;
      const mask = context.register(context.stream(art, { Type: "XObject", Subtype: "Image", Name: "Mask" }));
      const picture = context.register(context.stream(art, { Type: "XObject", Subtype: "Image", SMask: mask }));
      doc.getPage(0).node.setXObject(N("Logo"), picture);
    });
    const parts = await Promise.all([101, 102, 103].map(async (width, index) => ({ bytes: await sheet(width), name: String(index), positions: [index] })));
    const bytes = await joinPlanPdfs(parts);
    expect(bytes.length).toBeLessThan(45_000);
    const joined = await PDFDocument.load(bytes);
    for (const page of joined.getPages()) {
      const picture = page.node.Resources()!.lookup(N("XObject"), PDFDict).lookup(N("Logo"), PDFStream);
      expect(picture.getContents()).toEqual(art);
      expect(picture.dict.lookup(N("SMask"), PDFStream).getContents()).toEqual(art);
    }
  });
});
