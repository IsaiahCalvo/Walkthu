import JSZip from "jszip";
import { expect, it, vi } from "vitest";
import { buildNodeListXlsx } from "./node-list-xlsx";
import { saveToOneDrive } from "./microsoft-drive";

it("exports styled cells as a workbook and uploads those bytes to a SharePoint library", async () => {
  const bytes = new Uint8Array(await buildNodeListXlsx({
    floors: [],
    nodes: [{
      id: "n1", floor_id: "f1", floorLabel: "L2", title: "=A1<&", nodeTypeId: "camera",
      pageIndex: 0, xPct: 0, yPct: 0, updated_at: "2026-12-07T00:00:00Z",
    }],
    nodeTypes: [], nodeMedia: {}, nodeAudio: {}, nodeNotes: {}, audioRanges: [], transcriptCues: [],
  }));
  const zip = await JSZip.loadAsync(bytes);
  const sheet = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  expect(sheet).toContain('autoFilter ref="A1:H2"');
  expect(sheet).toContain('r="A1" s="1"');
  expect(sheet).toContain('r="B2"><v>1</v>');
  expect(sheet).toContain('r="C2" s="2" t="inlineStr"><is><t xml:space="preserve">=A1&lt;&amp;');
  expect(sheet).toContain("2026-12-07T00:00:00Z");
  expect(await zip.file("xl/styles.xml")!.async("string")).toContain('patternType="solid"');

  const invoke = vi.fn(async () => ({ data: { uploadUrl: "https://upload.example/session" }, error: null }));
  const upload = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "0" } }))
    .mockResolvedValueOnce(Response.json({ name: "Nodes.xlsx", webUrl: "https://team.sharepoint.com/Nodes.xlsx" }));
  const folder = "~drive~library/Plans";

  await expect(saveToOneDrive({ functions: { invoke } }, { bytes, name: "Nodes.xlsx", folder }, upload))
    .resolves.toEqual({ name: "Nodes.xlsx", webUrl: "https://team.sharepoint.com/Nodes.xlsx" });
  expect(invoke).toHaveBeenCalledWith("sheet-sync", { body: { action: "driveCreate", folder, title: "Nodes.xlsx" } });
  expect(upload).toHaveBeenCalledTimes(2);
  expect(upload).toHaveBeenLastCalledWith("https://upload.example/session", expect.objectContaining({ method: "PUT", body: bytes }));
});

it.each([
  ["quotes", '"North" and \x27West\x27', '"North" and \x27West\x27'],
  ["line breaks", "North\r\nWest\nEast", "North&#13;\nWest\nEast"],
  ["control characters", "North\u0000\u000B\u001F\tWest", "North\tWest"],
  ["literal Excel escapes", "North_x000D_West", "North_x005F_x000D_West"],
])("writes %s safely in an inline text cell", async (_label, title, expected) => {
  const bytes = await buildNodeListXlsx({
    floors: [],
    nodes: [{
      id: "n1", floor_id: "f1", floorLabel: "L2", title, nodeTypeId: "camera",
      pageIndex: 0, xPct: 0, yPct: 0, updated_at: "2026-12-07T00:00:00Z",
    }],
    nodeTypes: [], nodeMedia: {}, nodeAudio: {}, nodeNotes: {}, audioRanges: [], transcriptCues: [],
  });
  const zip = await JSZip.loadAsync(bytes);
  const sheet = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  expect(sheet).toContain('<c r="C2" s="2" t="inlineStr"><is><t xml:space="preserve">' + expected + "</t></is></c>");
});

it("names a renamed walk's only plan after the walk in the Floor column (#376)", async () => {
  const bytes = await buildNodeListXlsx({
    walkthroughName: "Chain-1216B Alpine",
    floors: [{ id: "f1", name: "Chain-1216B-Alpine-plan", level_index: 0 } as never],
    nodes: [{
      id: "n1", floor_id: "f1", floorLabel: null, title: "CAM1", nodeTypeId: null,
      pageIndex: 0, xPct: 0, yPct: 0, updated_at: "2026-12-07T00:00:00Z",
    } as never],
    nodeTypes: [], nodeMedia: {}, nodeAudio: {}, nodeNotes: {}, audioRanges: [], transcriptCues: [],
  });
  const sheet = await (await JSZip.loadAsync(bytes)).file("xl/worksheets/sheet1.xml")!.async("string");
  expect(sheet).toContain('<c r="A2" s="2" t="inlineStr"><is><t xml:space="preserve">Chain-1216B Alpine</t>');
  expect(sheet).not.toContain("Chain-1216B-Alpine-plan");
});
