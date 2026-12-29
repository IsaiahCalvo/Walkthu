// @vitest-environment node
import { strToU8, Zip, ZipDeflate, zipSync } from "fflate";
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { expect, it } from "vitest";
import { importVisioFloor } from "./visio-import";
import { ArchiveLimitError, safeUnzip } from "@/vendor/survey-viewer/src/utils/visio/safe-unzip.ts";
import { readVisioXml } from "@/vendor/survey-viewer/src/utils/visio/visio-read.ts";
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

function archiveWithUnderstatedSizes(entries: Record<string, Uint8Array>) {
  const zip = zipSync(entries);
  const data = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.byteLength - 22;
  const count = data.getUint16(end + 10, true);
  let directory = data.getUint32(end + 16, true);
  for (let index = 0; index < count; index++) {
    const localHeader = data.getUint32(directory + 42, true);
    data.setUint32(localHeader + 22, 10, true);
    data.setUint32(directory + 24, 10, true);
    directory += 46 + data.getUint16(directory + 28, true)
      + data.getUint16(directory + 30, true) + data.getUint16(directory + 32, true);
  }
  return zip;
}

it("stops inflating an entry whose ZIP headers understate its size", () => {
  const zip = archiveWithUnderstatedSizes({ "large.xml": new Uint8Array(8 * 1024 * 1024) });
  expect(() => safeUnzip(zip, undefined, 64 * 1024)).toThrow(ArchiveLimitError);
});

it("enforces the actual ZIP budget across entries", () => {
  const zip = archiveWithUnderstatedSizes({
    "first.xml": new Uint8Array(40 * 1024),
    "second.xml": new Uint8Array(40 * 1024),
  });
  expect(() => safeUnzip(zip, undefined, 64 * 1024)).toThrow(ArchiveLimitError);
});

it.each(["../evil.xml", "/etc/passwd", "\\evil"])("rejects unsafe Visio ZIP entry %s", (name) => {
  expect(() => safeUnzip(zipSync({ [name]: strToU8("<evil/>") }))).toThrow("Invalid Visio package entry path.");
});

it.each([
  '<!DOCTYPE VisioDocument SYSTEM "file:///etc/passwd"><VisioDocument/>',
  '<!DOCTYPE VisioDocument [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><VisioDocument>&xxe;</VisioDocument>',
  '<!ENTITY xxe "expanded"><VisioDocument>&xxe;</VisioDocument>',
])("rejects Visio XML declarations that could define or load entities", (xml) => {
  expect(() => readVisioXml(strToU8(xml))).toThrow("Malformed Visio XML.");
});

it("preserves entity references as text when no declaration is present", () => {
  expect(readVisioXml(strToU8("<Text>&xxe;</Text>")).text).toBe("&xxe;");
});

it("reads deflated ZIP entries with data descriptors across input chunks", () => {
  const input = new Uint8Array(12 * 1024).fill(42);
  const chunks: Uint8Array[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    chunks.push(chunk);
  });
  const entry = new ZipDeflate("page.xml", { level: 0 });
  zip.add(entry);
  entry.push(input, true);
  zip.end();

  expect(safeUnzip(Buffer.concat(chunks))["page.xml"]).toEqual(input);
});
