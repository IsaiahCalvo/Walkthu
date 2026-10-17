import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, PDFString } from "pdf-lib";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";

describe("reordered PDF export", () => {
  it("moves page objects with their forms, links and saved annotations", async () => {
    const source = await PDFDocument.create();
    const pages = [0, 1, 2].map((index) =>
      source.addPage([300 + index * 100, 500]),
    );
    const field = source.getForm().createTextField("office");
    field.setText("Room 201");
    field.addToPage(pages[1], { x: 20, y: 30, width: 100, height: 20 });
    const note = source.context.obj({
      Type: "Annot",
      Subtype: "Text",
      Rect: [10, 10, 20, 20],
      Contents: PDFString.of("original page zero"),
      NM: PDFString.of("source-note"),
    });
    pages[0].node.set(
      PDFName.of("Annots"),
      source.context.obj([source.context.register(note)]),
    );
    const input = await source.save();
    const output = (await bakeAnnotationsIntoPdf(
      input,
      {
        3: [
          {
            type: "ink",
            id: "saved-stroke",
            paths: [
              [
                { xPct: 0.1, yPct: 0.2 },
                { xPct: 0.5, yPct: 0.6 },
              ],
            ],
            color: "#111111",
            strokeWidthPx: 2,
            opacity: 1,
          },
        ],
      },
      { pageOrder: [2, 0, 1] },
    )) as Uint8Array;
    const result = await PDFDocument.load(output);
    expect(result.getPages().map((page) => page.getWidth())).toEqual([
      500, 300, 400,
    ]);
    expect(result.getPage(0).node.Annots()?.size()).toBe(1);
    expect(result.getPage(1).node.Annots()?.size()).toBe(1);
    expect(result.getPage(2).node.Annots()?.size()).toBe(1);
    expect(result.getForm().getTextField("office").getText()).toBe("Room 201");
    expect(
      result
        .getForm()
        .getTextField("office")
        .acroField.getWidgets()[0]
        .P()
        ?.toString(),
    ).toBe(result.getPage(2).ref.toString());
  });
});
