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
  const folder = "site:drive:library/Plans";

  await expect(saveToOneDrive({ functions: { invoke } }, { bytes, name: "Nodes.xlsx", folder }, upload))
    .resolves.toEqual({ name: "Nodes.xlsx", webUrl: "https://team.sharepoint.com/Nodes.xlsx" });
  expect(invoke).toHaveBeenCalledWith("sheet-sync", { body: { action: "driveCreate", folder, title: "Nodes.xlsx" } });
  expect(upload).toHaveBeenCalledTimes(2);
  expect(upload).toHaveBeenLastCalledWith("https://upload.example/session", expect.objectContaining({ method: "PUT", body: bytes }));
});
