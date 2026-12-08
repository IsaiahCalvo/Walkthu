import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { parseImportKvjob, type ImportPage } from "./import-kvjob";

const underlay = z.object({
  kind: z.enum(["pdf", "image"]),
  mimeType: z.string(),
  bytesBase64: z.string().min(1),
  page: z.number().int().positive().default(1),
});
const plot = z.object({
  kind: z.literal("plot.plt"),
  version: z.union([z.literal(1), z.literal(2)]),
  files: z.record(z.string(), z.string()).optional(),
  project: z.object({ name: z.string() }),
  sections: z.array(z.object({ sheets: z.array(z.object({
    name: z.string(),
    viewport: z.object({ underlay: z.object({ source: underlay }).nullish() }).optional(),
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

export async function parsePlotJob(blob: Blob, title: string): Promise<{ title: string; pages: ImportPage[] }> {
  const signature = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
  if (signature[0] === 0x50 && signature[1] === 0x4b) return parseImportKvjob(blob);

  title = title.trim().slice(0, 200) || "Plot drawing";
  if (new TextDecoder().decode(signature) === "%PDF-") {
    const pdf = await PDFDocument.load(await blob.arrayBuffer());
    if (!pdf.getPageCount()) throw new Error("The Plot PDF has no pages.");
    return { title, pages: [{ title, file: pdfFile(blob, title), pins: [] }] };
  }

  const job = plot.safeParse(await blob.text().then((text) => JSON.parse(text)).catch(() => null));
  if (!job.success) throw new Error("The cloud file is not a readable Plot drawing.");
  const sheets = job.data.sections.flatMap(({ sheets }) => sheets.filter(({ viewport }) => viewport?.underlay));
  if (!sheets.length) throw new Error("This Plot drawing has no background plans to import.");
  if (sheets.length > 500) throw new Error("A Plot drawing can have up to 500 background plans per import.");
  const pages: ImportPage[] = [];
  for (const { name, viewport } of sheets) {
    if (!viewport?.underlay) continue;
    const sheetTitle = name.trim().slice(0, 200) || `Sheet ${pages.length + 1}`;
    const bytes = await underlayPdf(viewport.underlay.source, job.data.files).catch(() => {
      throw new Error(`Could not read the background plan for ${sheetTitle}.`);
    });
    pages.push({ title: sheetTitle, file: pdfFile(new Uint8Array(bytes), sheetTitle), pins: [] });
  }
  return { title: job.data.project.name.trim().slice(0, 200) || title, pages };
}
