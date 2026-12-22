import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { parseImportKvjob, type ImportJob, type ImportPage, type ImportPin } from "./import-kvjob";
import { SUITE_UUID } from "./suite-transfer";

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
const plotDevice = z.object({
  id: z.string(),
  suiteId: z.string().optional().catch(undefined),
  name: z.string(),
  blockId: z.string().optional().catch(undefined),
  status: z.string().optional().catch(undefined),
  placement: z.object({ kind: z.literal("placed"), sheetId: z.string(), xIn: z.number(), yIn: z.number() }),
  fields: z.object({ location: z.string().optional() }).optional().catch(undefined),
});
const plotStencil = z.object({
  blocks: z.array(z.object({ id: z.string(), categoryId: z.string().nullish() })),
  categories: z.array(z.object({ id: z.string(), name: z.string() })),
});
const plot = z.object({
  kind: z.literal("plot.plt"),
  version: z.union([z.literal(1), z.literal(2)]),
  files: z.record(z.string(), z.string()).optional(),
  project: z.object({ name: z.string() }),
  devices: z.array(z.unknown()).catch([]),
  stencil: plotStencil.catch({ blocks: [], categories: [] }),
  sections: z.array(z.object({ sheets: z.array(z.object({
    id: z.string().optional(),
    name: z.string(),
    viewport: z.object({ underlay: z.object({
      source: underlay, placement: placement.optional().catch(undefined),
    }).nullish() }).optional(),
  })) })),
});

function pdfFile(bytes: Uint8Array<ArrayBuffer> | Blob, title: string) {
  return new File([bytes], `${title.replace(/[\\/]/g, "_")}.pdf`, { type: "application/pdf" });
}

const FILE_REF = "plot-file:";

async function underlayPdf(source: z.infer<typeof underlay>, files?: Record<string, string>) {
  let encoded = source.bytesBase64;
  if (encoded.startsWith(FILE_REF)) {
    const id = encoded.slice(FILE_REF.length);
    if (!files || !Object.hasOwn(files, id)) throw new Error("The background plan is missing.");
    encoded = files[id];
  }
  const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
  const plan = await PDFDocument.create();
  if (source.kind === "pdf") {
    const pdf = await PDFDocument.load(bytes);
    const [page] = await plan.copyPages(pdf, [source.page - 1]);
    plan.addPage(page);
  } else {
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
  return plan.save();
}

const share = (at: number, start: number, size: number) => Math.min(1, Math.max(0, (at - start) / size));

/**
 * The job's placed devices as nodes, by sheet id: the same devices Plot puts
 * in its own .kvjob export (not the ones marked for removal). The page here is
 * the plan alone, not the whole sheet, so a spot is a share of the plan.
 */
function plotPins(job: z.infer<typeof plot>): Map<string, ImportPin[]> {
  const categoryNames = new Map(job.stencil.categories.map(({ id, name }) => [id, name.trim().slice(0, 200)]));
  const categoryOfBlock = new Map(job.stencil.blocks.map(({ id, categoryId }) => [id, categoryId ? categoryNames.get(categoryId) : undefined]));
  const plans = new Map(job.sections.flatMap(({ sheets }) => sheets).flatMap(({ id, viewport }) =>
    id && viewport?.underlay?.placement ? [[id, viewport.underlay.placement] as const] : []));
  const pins = new Map<string, ImportPin[]>();
  for (const entry of job.devices) {
    const device = plotDevice.safeParse(entry).data;
    if (!device || device.status === "remove") continue;
    const { sheetId, xIn, yIn } = device.placement;
    const plan = plans.get(sheetId);
    if (!plan) continue;
    const categoryName = device.blockId ? categoryOfBlock.get(device.blockId) : undefined;
    const suiteId = device.suiteId ?? device.id;
    const onSheet = pins.get(sheetId) ?? [];
    pins.set(sheetId, onSheet);
    onSheet.push({
      tag: device.name.slice(0, 250),
      position: { x: share(xIn, plan.xIn, plan.widthIn), y: share(yIn, plan.yIn, plan.heightIn) },
      suiteId: categoryName && SUITE_UUID.test(suiteId) ? suiteId : undefined,
      categoryName,
      location: device.fields?.location?.trim().slice(0, 200) || undefined,
      media: [],
    });
  }
  return pins;
}

export async function parsePlotJob(blob: Blob, title: string): Promise<ImportJob> {
  const signature = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
  if (signature[0] === 0x50 && signature[1] === 0x4b) return parseImportKvjob(blob);

  title = title.trim().slice(0, 200) || "Plot drawing";
  const leftOut = { pages: 0, media: 0, marks: 0 };
  if (new TextDecoder().decode(signature) === "%PDF-") {
    const pdf = await PDFDocument.load(await blob.arrayBuffer());
    if (!pdf.getPageCount()) throw new Error("The Plot PDF has no pages.");
    return { title, pages: [{ title, file: pdfFile(blob, title), place: {}, pins: [], marks: [] }], leftOut };
  }

  const job = plot.safeParse(await blob.text().then((text) => JSON.parse(text)).catch(() => null));
  if (!job.success) throw new Error("The cloud file is not a readable Plot drawing.");
  const sheets = job.data.sections.flatMap(({ sheets }) => sheets.filter(({ viewport }) => viewport?.underlay));
  if (!sheets.length) throw new Error("This Plot drawing has no background plans to import.");
  if (sheets.length > 500) throw new Error("A Plot drawing can have up to 500 background plans per import.");
  const pins = plotPins(job.data);
  const pages: ImportPage[] = [];
  for (const { id, name, viewport } of sheets) {
    if (!viewport?.underlay) continue;
    const sheetTitle = name.trim().slice(0, 200) || `Sheet ${pages.length + 1}`;
    const bytes = await underlayPdf(viewport.underlay.source, job.data.files).catch(() => {
      throw new Error(`Could not read the background plan for ${sheetTitle}.`);
    });
    pages.push({ title: sheetTitle, file: pdfFile(new Uint8Array(bytes), sheetTitle), place: {}, pins: (id && pins.get(id)) || [], marks: [] });
  }
  return { title: job.data.project.name.trim().slice(0, 200) || title, pages, leftOut };
}
