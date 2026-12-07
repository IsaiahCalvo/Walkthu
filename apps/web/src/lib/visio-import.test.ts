// @vitest-environment node
import { strToU8, zipSync } from "fflate";
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { expect, it } from "vitest";
import { importVisioFloor } from "./visio-import";
const visio = "http://schemas.microsoft.com/office/visio/2012/main";
const rels = "http://schemas.openxmlformats.org/package/2006/relationships";
const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const type = "http://schemas.microsoft.com/visio/2010/relationships";
const link = (id: string, kind: string, target: string) => `<Relationship Id="${id}" Type="${type}/${kind}" Target="${target}"/>`;
const relationships = (body: string) => `<Relationships xmlns="${rels}">${body}</Relationships>`;
const element = (name: string, body: string) => `<${name} xmlns="${visio}" xmlns:r="${office}">${body}</${name}>`;
const cell = (name: string, value: number) => `<Cell N="${name}" V="${value}"/>`;
const row = (kind: string, x: number, y: number) => `<Row T="${kind}">${cell("X", x)}${cell("Y", y)}</Row>`;
const artwork = `<Shapes><Shape ID="1">${cell("Width", 3)}${cell("Height", 2)}
<Section N="Geometry">${cell("NoFill", 1)}${row("MoveTo", 0, 0)}${row("LineTo", 3, 0)}${row("LineTo", 3, 2)}</Section>
<Section N="Connection">${row("Connection", 3, 1)}</Section>
<Text>Room <cp IX="0"/>101</Text></Shape></Shapes>`;

function fixture(kind: "masters" | "pages") {
  const master = kind === "masters";
  const item = master ? "Master" : "Page";
  const contents = master ? "MasterContents" : "PageContents";
  const stem = item.toLowerCase();
  const entries = [1, 2];
  const settings = master ? "" : `<PageSheet>${cell("PageWidth", 12)}${cell("PageHeight", 8)}</PageSheet>`;
  const contentTypes = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>';
  const parts: Record<string, string> = {
    "[Content_Types].xml": contentTypes,
    "_rels/.rels": relationships(link("rId1", "document", "visio/document.xml")),
    "visio/document.xml": element("VisioDocument", ""),
    "visio/_rels/document.xml.rels": relationships(link("rId1", kind, `${kind}/${kind}.xml`)),
    [`visio/${kind}/${kind}.xml`]: element(item + "s", entries.map((n) => `<${item} ID="${n}" Name="${item} ${n}">${settings}<Rel r:id="rId${n}"/></${item}>`).join("")),
    [`visio/${kind}/_rels/${kind}.xml.rels`]: relationships(entries.map((n) => link(`rId${n}`, stem, `./${stem}${n}.xml`)).join("")),
  };
  for (const n of entries) parts[`visio/${kind}/${stem}${n}.xml`] = element(contents, artwork);
  return zipSync(Object.fromEntries(Object.entries(parts).map(([name, xml]) => [name, strToU8(xml)])));
}

it("converts Visio pages into a PDF with vector lines and labels", async () => {
  const bytes = new Uint8Array(fixture("pages"));
  const file = await importVisioFloor(new File([bytes], "Room plans.vsdx"));
  expect(file.name).toBe("Room plans.pdf");
  expect(file.type).toBe("application/pdf");
  const pdf = await PDFDocument.load(await file.arrayBuffer());
  expect(pdf.getPages().map((page) => page.getSize())).toEqual([
    { width: 864, height: 576 },
    { width: 864, height: 576 },
  ]);
  const contents = pdf.getPage(0).node.Contents() as PDFArray;
  const stream = contents.lookup(0, PDFRawStream);
  const commands = new TextDecoder().decode(decodePDFRawStream(stream).decode());
  expect(commands).toMatch(/0 0 m\s+216 0 l\s+216 144 l/);
  expect(commands).toContain("526F6F6D20313031");
});


it("rejects invalid Visio packages", async () => {
  const file = new File(["not a Visio drawing"], "fake.vsdx");
  await expect(importVisioFloor(file)).rejects.toThrow();
});
