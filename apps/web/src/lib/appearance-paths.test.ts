import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PDFDocument, PDFName } from "pdf-lib";
import { expect, it } from "vitest";
import { traceOperations, type PaintedPath } from "./appearance-paths";
import { traceAppearance } from "./pdf-export/appearance-content";

const rounded = (painted: PaintedPath[] | null) => painted?.map((path) => ({
  ...path,
  strokeOpacity: Number(path.strokeOpacity.toFixed(2)), fillOpacity: Number(path.fillOpacity.toFixed(2)),
  width: Number(path.width.toFixed(2)), dash: path.dash.map((run) => Number(run.toFixed(2))),
  runs: path.runs.map((run) => ({
    ...run, points: run.points.map(({ x, y }) => [Number(x.toFixed(1)), Number(y.toFixed(1))]),
  })),
}));

it("reads the same picture from PDF.js's operations and from the file itself", async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const { context } = doc;
  const inner = context.register(context.flateStream("0 0 1 rg 0 0 m 10 0 l 10 10 l h f", {
    Type: "XObject", Subtype: "Form", BBox: [0, 0, 20, 20], Matrix: [2, 0, 0, 2, 5, 5],
  }));
  const form = context.flateStream([
    "/G gs q 1 0 0 RG 3 w [6 2] 0 d 10 10 m 60 40 l S Q",
    "0 1 0 RG 0.5 g 2 w 20 20 m 20 60 50 60 50 20 c b",
    "q 1 0 0 1 10 10 cm /X Do Q",
    "5 5 30 20 re n",
  ].join("\n"), {
    Type: "XObject", Subtype: "Form", BBox: [0, 0, 100, 50],
    Resources: { XObject: { X: inner }, ExtGState: { G: { CA: 0.4, ca: 0.6 } } },
  });
  const rect = { x1: 40, y1: 60, x2: 240, y2: 160 };
  page.node.set(PDFName.of("Annots"), context.obj([context.register(context.obj({
    Type: "Annot", Subtype: "Ink", Rect: [40, 60, 240, 160], InkList: [[40, 60, 240, 160]], F: 4,
    AP: { N: context.register(form) },
  }))]));

  const file = await getDocument({ data: await doc.save(), useSystemFonts: true }).promise;
  const ops = await (await file.getPage(1)).getOperatorList();
  const begin = ops.fnArray.indexOf(80), end = ops.fnArray.indexOf(81);
  expect(end).toBeGreaterThan(begin);
  const shown = traceOperations(ops, begin, end);
  expect(shown).toHaveLength(3);
  expect(shown![0]).toMatchObject({ strokeColor: "#ff0000", width: 6, dash: [12, 4], stroke: true, fill: false });
  expect(rounded(shown)).toEqual(rounded(traceAppearance(form, rect)));
});
