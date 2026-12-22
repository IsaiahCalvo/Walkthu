import JSZip from "jszip";
import { buildNodeListRows, type NodeListInput } from "./node-list-export";

// The place columns match the node list (CSV), in its words and order (#1000).
const headers = [
  "Node #", "Node", "Category", "Plan", "Page", "Building", "Wing", "Floor", "Location",
  "Notes", "What was said", "Status", "Updated",
];
const widths = [10, 28, 25, 28, 8, 16, 12, 12, 24, 48, 56, 14, 26];
const lastColumn = String.fromCharCode(64 + headers.length);
const sheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const packageNs = "http://schemas.openxmlformats.org/package/2006";
const relationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function escapeCell(value: string) {
  return Array.from(value).filter((char) => {
    const cp = char.codePointAt(0)!;
    return cp === 9 || cp === 10 || cp === 13 || (cp >= 32 && cp <= 0xd7ff)
      || (cp >= 0xe000 && cp <= 0xfffd) || cp >= 0x10000;
  }).join("").replace(/_x[0-9a-f]{4}_/gi, (token) => "_x005F_" + token.slice(1))
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#13;");
}

export async function buildNodeListXlsx(input: NodeListInput) {
  const rows = buildNodeListRows(input, (node, row, index) => [
    String(index + 1),
    ...row.slice(0, 8), // Node to Location
    row[10]!,
    row[15]!,
    "", // Walkthru nodes do not have a status field.
    node.updated_at,
  ]);
  const grid = [headers, ...rows].map((row, index) => {
    const n = index + 1;
    return `<row r="${n}">${row.map((value, column) => {
      const ref = String.fromCharCode(65 + column) + n;
      if (index > 0 && column === 0) return `<c r="${ref}"><v>${value}</v></c>`;
      return `<c r="${ref}" s="${index === 0 ? 1 : 2}" t="inlineStr"><is><t xml:space="preserve">${escapeCell(value)}</t></is></c>`;
    }).join("")}</row>`;
  }).join("");
  const range = `A1:${lastColumn}${rows.length + 1}`;
  const zip = new JSZip();
  zip.file("[Content_Types].xml", xml + `<Types xmlns="${packageNs}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`);
  zip.file("_rels/.rels", xml + `<Relationships xmlns="${packageNs}/relationships"><Relationship Id="rId1" Type="${relationships}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file("xl/workbook.xml", xml + `<workbook xmlns="${sheet}" xmlns:r="${relationships}"><sheets><sheet name="Nodes" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", xml + `<Relationships xmlns="${packageNs}/relationships"><Relationship Id="rId1" Type="${relationships}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${relationships}/styles" Target="styles.xml"/></Relationships>`);
  zip.file("xl/styles.xml", xml + `<styleSheet xmlns="${sheet}">
    <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>
    <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF234666"/><bgColor indexed="64"/></patternFill></fill></fills>
    <borders count="1"><border/></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  </styleSheet>`);
  zip.file("xl/worksheets/sheet1.xml", xml + `<worksheet xmlns="${sheet}"><dimension ref="${range}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join("")}</cols><sheetData>${grid}</sheetData><autoFilter ref="${range}"/></worksheet>`);
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}
