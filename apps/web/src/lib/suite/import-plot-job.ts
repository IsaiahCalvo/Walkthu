import { NODE_LOCATION_MAX } from "@walkthrough/shared";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import {
  clean, mediaType, parseImportKvjob, placeOf, MAX_IMPORT_FILE_BYTES,
  type ImportJob, type ImportLeftOut, type ImportMedia, type ImportPage, type ImportPin,
} from "./import-kvjob";
import { pageCameFrom } from "./brought-media";
import { openBroughtPdf } from "./brought-pdf";
import { copyPageAlone } from "./copy-page-alone";
import { strokeFromMarkup, type ImportMarkup } from "./import-marks";
import { SUITE_UUID } from "./suite-transfer";
import { shownPageBox, uprightPageBoxes } from "@/lib/pdf-export/upright-boxes";
import { uprightSpot } from "@/vendor/survey-viewer/src/suite/walkMarkup.js";

const underlay = z.object({
  kind: z.enum(["pdf", "image"]),
  mimeType: z.string(),
  bytesBase64: z.string().min(1),
  page: z.number().int().positive().default(1),
});
/** Where the plan page sits on Plot's sheet, in inches. */
const placement = z.object({
  xIn: z.number(), yIn: z.number(), widthIn: z.number().positive(), heightIn: z.number().positive(),
});
const words = z.string().max(100_000).nullish().catch(undefined);
const plotDevice = z.object({
  id: z.string(),
  suiteId: z.string().optional().catch(undefined),
  name: z.string(),
  blockId: z.string().optional().catch(undefined),
  status: z.string().optional().catch(undefined),
  placement: z.object({ kind: z.literal("placed"), sheetId: z.string(), xIn: z.number(), yIn: z.number() }),
  fields: z.object({ location: z.string().optional() }).optional().catch(undefined),
  description: words,
  buildingFloor: z.number().optional().catch(undefined),
  wing: words,
  jobAttachments: z.array(z.unknown()).max(1000).optional().catch(undefined),
});
const attachment = z.object({
  mediaId: z.string().optional().catch(undefined),
  kind: z.enum(["photo", "video", "audio"]),
  file: z.string().regex(/^media\/[A-Za-z0-9][A-Za-z0-9._-]*$/),
  bytesBase64: z.string().min(1),
});
const floorArea = z.object({
  xIn: z.number(), yIn: z.number(), widthIn: z.number().positive(), heightIn: z.number().positive(), building: words,
});
const point = z.object({ xIn: z.number(), yIn: z.number() });
/** The marks the field drew, on their own layer: the ones Plot puts in its own .kvjob export. */
const fieldMark = z.object({
  id: z.string().min(1).max(200).optional().catch(undefined),
  layerId: z.literal("layer-field-marks"),
  geom: z.discriminatedUnion("kind", [
    z.object({ kind: z.enum(["line", "arrow", "rectangle", "cloud"]), a: point, b: point }),
    z.object({ kind: z.literal("polyline"), points: z.array(point).max(10_000), closed: z.boolean().optional() }),
    z.object({ kind: z.literal("pen"), points: z.array(point).max(10_000) }),
    z.object({ kind: z.literal("callout"), tip: point, knee: point.nullish(), origin: point, text: z.string() }),
    z.object({ kind: z.literal("text"), origin: point, text: z.string() }),
  ]),
  stroke: z.object({ color: words }).optional().catch(undefined),
});
const plotStencil = z.object({
  blocks: z.array(z.object({ id: z.string(), categoryId: z.string().nullish() })),
  categories: z.array(z.object({ id: z.string(), name: z.string() })),
});
const plot = z.object({
  kind: z.literal("plot.plt"),
  version: z.union([z.literal(1), z.literal(2)]),
  files: z.record(z.string(), z.string()).optional(),
  project: z.object({ id: words, name: z.string() }),
  devices: z.array(z.unknown()).catch([]),
  stencil: plotStencil.catch({ blocks: [], categories: [] }),
  sections: z.array(z.object({ sheets: z.array(z.object({
    id: z.string().optional(),
    /** What Plot calls this Sheet for other apps once its number is not the one it went out by. */
    suiteKey: words,
    name: z.string(),
    building: words,
    wing: words,
    buildingFloor: z.number().optional().catch(undefined),
    importedFloorLabel: words,
    floorAreas: z.array(floorArea).optional().catch(undefined),
    shapes: z.array(z.unknown()).optional().catch(undefined),
    viewport: z.object({ underlay: z.object({
      source: underlay, placement: placement.optional().catch(undefined),
    }).nullish() }).optional(),
  })) })),
});

function pdfFile(bytes: Uint8Array<ArrayBuffer> | Blob, title: string) {
  return new File([bytes], `${title.replace(/[\\/]/g, "_")}.pdf`, { type: "application/pdf" });
}

const FILE_REF = "plot-file:";

type PlotJob = z.infer<typeof plot>;
type PlotSheet = PlotJob["sections"][number]["sheets"][number];

/** A file in the drawing: its own bytes, or the shared copy a `plot-file:<id>` names. */
function plotFileText(encoded: string, files?: Record<string, string>): string {
  if (!encoded.startsWith(FILE_REF)) return encoded;
  const id = encoded.slice(FILE_REF.length);
  if (!files || !Object.hasOwn(files, id)) throw new Error("The background plan is missing.");
  return files[id];
}

const decode = (encoded: string) => Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));

/** One sheet's plan as its own PDF. `opened` keeps each PDF, since many sheets show pages of the same one. */
async function underlayPdf(source: z.infer<typeof underlay>, files: Record<string, string> | undefined, opened: Map<string, Promise<PDFDocument>>) {
  const encoded = plotFileText(source.bytesBase64, files);
  const plan = await PDFDocument.create();
  if (source.kind === "pdf") {
    const pdf = opened.get(encoded) ?? openBroughtPdf(decode(encoded)).then(({ doc }) => uprightPageBoxes(doc));
    opened.set(encoded, pdf);
    await copyPageAlone(await pdf, plan, source.page - 1);
  } else {
    const bytes = decode(encoded);
    let image;
    if (source.mimeType === "image/png") image = await plan.embedPng(bytes);
    else if (/^image\/jpe?g$/i.test(source.mimeType)) image = await plan.embedJpg(bytes);
    else {
      const bitmap = await createImageBitmap(new Blob([bytes], { type: source.mimeType }));
      try {
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Could not read the plan image.");
        ctx.drawImage(bitmap, 0, 0);
        image = await plan.embedPng(canvas.toDataURL("image/png"));
      } finally {
        bitmap.close();
      }
    }
    const page = plan.addPage([image.width, image.height]);
    page.drawImage(image);
  }
  const page = plan.getPage(0);
  const { widthPt: width, heightPt: height } = shownPageBox(page);
  const turn = ((page.getRotation().angle % 360) + 360) % 360;
  return { bytes: await plan.save(), size: turn % 180 ? { width: height, height: width } : { width, height }, turn };
}

const share = (at: number, start: number, size: number) => Math.min(1, Math.max(0, (at - start) / size));

/**
 * A spot on Plot's sheet, in inches, as a share of the plan page. Plot places
 * the page as it shows, and Walkthru saves a drawn mark that way too.
 */
function spotOn(plan: z.infer<typeof placement>, at: { xIn: number; yIn: number }) {
  return { x: share(at.xIn, plan.xIn, plan.widthIn), y: share(at.yIn, plan.yIn, plan.heightIn) };
}

/** Plot's floor numbers as Plot prints them (floor-label.ts). */
function floorName(floor: number | undefined): string | undefined {
  if (floor === undefined) return undefined;
  if (floor === 1000) return "R";
  if (floor === -0.5) return "LL";
  if (floor === -0.25) return "G";
  if (floor >= 1 && floor % 1 === 0.5) return `M${Math.floor(floor)}`;
  return floor < 0 ? `P${-floor}` : String(floor);
}

const sheetPlace = (sheet: PlotSheet) =>
  placeOf({ building: sheet.building, wing: sheet.wing, floor: clean(sheet.importedFloorLabel) ?? floorName(sheet.buildingFloor) });

/** The smallest floor area that holds the spot: a sheet can show two buildings side by side. */
function areaAt(sheet: PlotSheet, at: { xIn: number; yIn: number }) {
  return (sheet.floorAreas ?? [])
    .filter((area) => at.xIn >= area.xIn && at.xIn <= area.xIn + area.widthIn && at.yIn >= area.yIn && at.yIn <= area.yIn + area.heightIn)
    .sort((a, b) => a.widthIn * a.heightIn - b.widthIn * b.heightIn)[0];
}

function attachedMedia(entries: readonly unknown[], files: Record<string, string> | undefined, leftOut: ImportLeftOut): ImportMedia[] {
  return entries.flatMap((entry) => {
    const found = attachment.safeParse(entry).data;
    try {
      // Four base64 letters hold three bytes.
      const encoded = found && plotFileText(found.bytesBase64, files);
      if (!found || !encoded || encoded.length * 0.75 > MAX_IMPORT_FILE_BYTES) throw new Error("Not a file Walkthru can keep.");
      const name = found.file.slice("media/".length);
      return [{ ...(found.mediaId ? { mediaId: found.mediaId } : {}), kind: found.kind, file: new File([decode(encoded)], name, { type: mediaType(name, found.kind) }) }];
    } catch {
      leftOut.media += 1;
      return [];
    }
  });
}

/**
 * The job's placed devices as nodes, by sheet id: the same devices Plot puts
 * in its own .kvjob export (not the ones marked for removal). The page here is
 * the plan alone, not the whole sheet, so a spot is a share of the plan.
 */
function plotPins(job: PlotJob, turns: ReadonlyMap<string, number>, leftOut: ImportLeftOut): Map<string, ImportPin[]> {
  const categoryNames = new Map(job.stencil.categories.map(({ id, name }) => [id, name.trim().slice(0, 200)]));
  const categoryOfBlock = new Map(job.stencil.blocks.map(({ id, categoryId }) => [id, categoryId ? categoryNames.get(categoryId) : undefined]));
  const sheets = new Map(job.sections.flatMap(({ sheets }) => sheets).flatMap((sheet) => sheet.id ? [[sheet.id, sheet] as const] : []));
  const pins = new Map<string, ImportPin[]>();
  for (const entry of job.devices) {
    const device = plotDevice.safeParse(entry).data;
    if (!device || device.status === "remove") continue;
    const { sheetId } = device.placement;
    const sheet = sheets.get(sheetId);
    const plan = sheet?.viewport?.underlay?.placement;
    if (!sheet || !plan) continue;
    const categoryName = device.blockId ? categoryOfBlock.get(device.blockId) : undefined;
    const suiteId = device.suiteId ?? device.id;
    const own = sheetPlace(sheet);
    const area = areaAt(sheet, device.placement);
    const onSheet = pins.get(sheetId) ?? [];
    pins.set(sheetId, onSheet);
    onSheet.push({
      ...placeOf({
        building: clean(area?.building) ?? own.building,
        wing: clean(device.wing) ?? own.wing,
        floor: (area && floorName(device.buildingFloor)) ?? own.floor,
      }),
      tag: device.name.slice(0, 250),
      // Walkthru saves a Node from the page before its own turn (pin-coords.ts).
      position: uprightSpot(spotOn(plan, device.placement), turns.get(sheetId) ?? 0),
      suiteId: categoryName && SUITE_UUID.test(suiteId) ? suiteId : undefined,
      categoryName,
      location: clean(device.fields?.location, NODE_LOCATION_MAX),
      note: clean(device.description),
      media: attachedMedia(device.jobAttachments ?? [], job.files, leftOut),
    });
  }
  return pins;
}

function markupOf(geom: z.infer<typeof fieldMark>["geom"]): { shape: ImportMarkup["shape"]; points: z.infer<typeof point>[]; text?: string } {
  switch (geom.kind) {
    case "polyline": return { shape: geom.closed ? "polygon" : "polyline", points: geom.points };
    case "pen": return { shape: "pen", points: geom.points };
    case "callout": return { shape: "callout", points: [geom.tip, ...(geom.knee ? [geom.knee] : []), geom.origin], text: geom.text };
    case "text": return { shape: "text", points: [geom.origin], text: geom.text };
    default: return { shape: geom.kind, points: [geom.a, geom.b] };
  }
}

function plotMarks(sheet: PlotSheet, page: { width: number; height: number }, leftOut: ImportLeftOut) {
  const plan = sheet.viewport?.underlay?.placement;
  return (sheet.shapes ?? []).flatMap((entry) => {
    // Plot's own drawing stays in Plot; only a field mark travels.
    if ((entry as { layerId?: unknown } | null)?.layerId !== "layer-field-marks") return [];
    const mark = fieldMark.safeParse(entry).data;
    const drawn = mark && markupOf(mark.geom);
    const stroke = drawn && plan && drawn.points.length ? strokeFromMarkup({
      kind: "markup", pageId: sheet.id ?? "", shape: drawn.shape, text: drawn.text, color: mark.stroke?.color,
      points: drawn.points.map((at) => spotOn(plan, at)),
    }, page) : null;
    if (stroke) return [{ ...(mark?.id ? { id: mark.id } : {}), kind: "pen" as const, stroke }];
    leftOut.marks += 1;
    return [];
  });
}

export async function parsePlotJob(blob: Blob, title: string): Promise<ImportJob> {
  const signature = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
  if (signature[0] === 0x50 && signature[1] === 0x4b) return parseImportKvjob(blob);

  title = title.trim().slice(0, 200) || "Plot drawing";
  const leftOut: ImportLeftOut = { pages: 0, media: 0, marks: 0 };
  if (new TextDecoder().decode(signature) === "%PDF-") {
    const pdf = (await openBroughtPdf(new Uint8Array(await blob.arrayBuffer()))).doc;
    if (!pdf.getPageCount()) throw new Error("The Plot PDF has no pages.");
    return { title, pages: [{ title, file: pdfFile(blob, title), place: {}, pins: [], marks: [] }], leftOut };
  }

  const job = plot.safeParse(await blob.text().then((text) => JSON.parse(text)).catch(() => null));
  if (!job.success) throw new Error("The cloud file is not a readable Plot drawing.");
  const sheets = job.data.sections.flatMap(({ sheets }) => sheets.filter(({ viewport }) => viewport?.underlay));
  if (!sheets.length) throw new Error("This Plot drawing has no background plans to import.");
  if (sheets.length > 500) throw new Error("A Plot drawing can have up to 500 background plans per import.");
  const opened = new Map<string, Promise<PDFDocument>>();
  const turns = new Map<string, number>();
  const pages: ImportPage[] = [];
  for (const sheet of sheets) {
    if (!sheet.viewport?.underlay) continue;
    const sheetTitle = sheet.name.trim().slice(0, 200) || `Sheet ${pages.length + 1}`;
    const { bytes, size, turn } = await underlayPdf(sheet.viewport.underlay.source, job.data.files, opened).catch(() => {
      throw new Error(`Could not read the background plan for ${sheetTitle}.`);
    });
    if (sheet.id) turns.set(sheet.id, turn);
    pages.push({
      title: sheetTitle, file: pdfFile(new Uint8Array(bytes), sheetTitle), place: sheetPlace(sheet),
      cameFrom: pageCameFrom({ app: "plot", jobId: job.data.project.id, nativeId: sheet.suiteKey || sheet.id, part: "plan" }),
      pins: [], marks: plotMarks(sheet, size, leftOut),
    });
  }
  const pins = plotPins(job.data, turns, leftOut);
  pages.forEach((page, index) => {
    const { id } = sheets[index];
    if (id) page.pins = pins.get(id) ?? [];
  });
  return { title: job.data.project.name.trim().slice(0, 200) || title, pages, leftOut };
}
