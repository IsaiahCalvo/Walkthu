import { PDFDocument, degrees } from "pdf-lib";
import { expect, it, vi } from "vitest";
import { parsePlotJob } from "./import-plot-job";

const SUITE = "00000000-0000-4000-8000-000000000001";
const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

async function drawing() {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 300]);
  // The page shows turned: Plot places it as it shows, 300 wide and 200 high.
  pdf.addPage([200, 300]).setRotation(degrees(90));
  const plan = (page: number) => ({ underlay: {
    source: { kind: "pdf", mimeType: "application/pdf", bytesBase64: "plot-file:f1", page },
    placement: { xIn: 2, yIn: 1, widthIn: 20, heightIn: 10 },
  } });
  const placed = (sheetId: string, xIn: number, yIn: number) => ({ kind: "placed", sheetId, xIn, yIn });
  return new Blob([JSON.stringify({
    kind: "plot.plt", version: 2, project: { id: "job-1", name: "School" },
    files: { f1: base64(await pdf.save()), f2: base64(new Uint8Array([1, 2, 3])) },
    sections: [{ sheets: [
      {
        id: "b01", name: "First floor", building: "Main", wing: "East", buildingFloor: 1.5, viewport: plan(1),
        floorAreas: [{ id: "a", xIn: 12, yIn: 1, widthIn: 10, heightIn: 10, buildingFloor: 2, building: "Gym" }],
        shapes: [
          { id: "s1", layerId: "layer-field-marks", stroke: { color: "#d32f2f" }, geom: { kind: "rectangle", a: { xIn: 2, yIn: 1 }, b: { xIn: 12, yIn: 6 } } },
          { id: "s2", layerId: "layer-shapes", stroke: { color: "#000000" }, geom: { kind: "line", a: { xIn: 2, yIn: 1 }, b: { xIn: 12, yIn: 6 } } },
          { id: "s3", layerId: "layer-field-marks", geom: { kind: "bezier" } },
        ],
      },
      {
        id: "b02", name: "Site", importedFloorLabel: "Ground", buildingFloor: 1, viewport: plan(2),
        shapes: [{ id: "s4", layerId: "layer-field-marks", geom: { kind: "line", a: { xIn: 7, yIn: 9 }, b: { xIn: 12, yIn: 6 } } }],
      },
    ] }],
    stencil: { blocks: [{ id: "dome", categoryId: "camera" }], categories: [{ id: "camera", name: "Camera" }] },
    devices: [
      {
        id: "n1", suiteId: SUITE, name: "CAM-1", blockId: "dome", buildingFloor: 1.5, wing: "West", description: "Mount high",
        fields: { location: "Lobby" }, placement: placed("b01", 7, 9),
        jobAttachments: [
          { mediaId: "m1", kind: "photo", file: "media/door.jpg", bytesBase64: "plot-file:f2" },
          { mediaId: "m2", kind: "photo", file: "media/gone.jpg" },
        ],
      },
      { id: "n2", name: "CAM-2", blockId: "dome", buildingFloor: 2, placement: placed("b01", 17, 2) },
      { id: "n3", name: "CAM-3", blockId: "dome", placement: placed("b02", 7, 9) },
    ],
  })]);
}

it("brings each device's notes, place, photos and field marks (#1004)", async () => {
  const { pages, leftOut } = await parsePlotJob(await drawing(), "x");
  expect(pages[0].place).toEqual({ building: "Main", wing: "East", floor: "M1" });
  expect(pages[0].pins).toMatchObject([
    {
      tag: "CAM-1", suiteId: SUITE, categoryName: "Camera", position: { x: 0.25, y: 0.8 },
      building: "Main", wing: "West", floor: "M1", location: "Lobby", note: "Mount high",
    },
    // It sits in the part of the sheet that shows another building.
    { tag: "CAM-2", building: "Gym", floor: "2" },
  ]);
  expect(pages[0].pins[0].media.map(({ kind, file }) => [kind, file.name, file.type, file.size])).toEqual([["photo", "door.jpg", "image/jpeg", 3]]);
  // The sheet the plan is on, and that only its plan came (KAL-1055).
  expect(pages.map((page) => page.cameFrom)).toEqual(["b01", "b02"].map((nativeId) => ({ app: "plot", jobId: "job-1", nativeId, part: "plan" })));
  expect(pages[0].marks).toHaveLength(1);
  expect(pages[0].marks[0].id).toBe("s1");
  expect(pages[0].marks[0].stroke).toMatchObject({ color: "#d32f2f", shape: { kind: "rect" } });
  expect(pages[0].marks[0].stroke.points[2]).toEqual({ xPct: 0.5, yPct: 0.5 });
  // One photo Plot never had the file of, one mark of a kind Walkthru can't draw.
  expect(leftOut).toEqual({ pages: 0, media: 1, marks: 1 });
});

it("puts a device and a mark on the right spot of a turned page (#1004)", async () => {
  const { pages } = await parsePlotJob(await drawing(), "x");
  expect(pages[1].place.floor).toBe("Ground");
  expect((await PDFDocument.load(await pages[1].file.arrayBuffer())).getPage(0).getRotation().angle).toBe(90);
  // A quarter across and 80% down the page as it shows. Walkthru saves a Node
  // from the page before its turn, and a drawn mark from the page as it shows.
  expect(pages[1].pins[0].position.x).toBeCloseTo(0.8);
  expect(pages[1].pins[0].position.y).toBeCloseTo(0.75);
  expect(pages[1].marks[0].stroke.points[0].xPct).toBeCloseTo(0.25);
  expect(pages[1].marks[0].stroke.points[0].yPct).toBeCloseTo(0.8);
});

it("reads a PDF that many sheets share once (#1007)", async () => {
  const blob = await drawing();
  const load = vi.spyOn(PDFDocument, "load");
  await parsePlotJob(blob, "x");
  expect(load).toHaveBeenCalledOnce();
  load.mockRestore();
});

it("names a sheet by the name it went out by, though its number changed since (KAL-1055)", async () => {
  const job = JSON.parse(await (await drawing()).text());
  job.sections[0].sheets[1].suiteKey = "b07";
  const { pages } = await parsePlotJob(new Blob([JSON.stringify(job)]), "x");
  expect(pages.map((page) => page.cameFrom?.nativeId)).toEqual(["b01", "b07"]);
  expect(pages[1].pins.map((pin) => pin.tag)).toEqual(["CAM-3"]);
});
