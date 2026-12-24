import PowerPoint from "pptxgenjs";

export const PPTX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

export type PlanSlide = { title: string; data: string; width: number; height: number };
export type NodeSlide = {
  id?: string; name: string; category: string; plan: string; page: string; notes: string;
  building?: string; wing?: string; floor?: string; location?: string;
};
export type NodeSlidePhoto = { data: string; width: number; height: number };

const PHOTOS_PER_SLIDE = 4;
// Inches down a slide, and lines of 12 pt text.
const SLIDE_BOTTOM = 7.1;
const NOTE_LINE = 0.2;
const LINE_CHARS = 135;
const WALK_NOTE_LINES = 28;

/** Text cut into lines a slide's width holds, so a long note can go on to the next slide. */
function textLines(text: string) {
  return text.split(/\r\n|\r|\n/).flatMap((paragraph) => {
    const lines: string[] = [];
    let rest = paragraph;
    while (rest.length > LINE_CHARS) {
      const space = rest.lastIndexOf(" ", LINE_CHARS);
      const cut = space > 0 ? space : LINE_CHARS;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut).trimStart();
    }
    return [...lines, rest];
  });
}

function xmlText(value: string) {
  // eslint-disable-next-line no-control-regex -- Apply the XML 1.0 character range.
  return value.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "");
}

export async function buildPowerPoint(
  title: string,
  plans: PlanSlide[],
  nodes: NodeSlide[],
  photos: ReadonlyMap<string, NodeSlidePhoto[]> = new Map(),
  photosLeftOut: ReadonlyMap<string, number> = new Map(),
  walkNote = "",
) {
  const deck = new PowerPoint();
  deck.layout = "LAYOUT_WIDE";
  deck.title = xmlText(title);
  deck.author = "Walkthru";
  const heading = (text: string) => {
    const slide = deck.addSlide();
    slide.addText(xmlText(text), { x: 0.5, y: 0.25, w: 12.33, h: 0.55, fontSize: 24, bold: true, fit: "shrink" });
    return slide;
  };
  for (const plan of plans) {
    const slide = heading(plan.title);
    const scale = Math.min(12.33 / plan.width, 6.1 / plan.height);
    const w = plan.width * scale;
    const h = plan.height * scale;
    slide.addImage({ data: plan.data, x: (13.33 - w) / 2, y: 1, w, h, altText: xmlText(plan.title) });
  }
  // The walk's own note comes before the Nodes, as in the PDF (KAL-960).
  const noteLines = walkNote.trim() ? textLines(walkNote.trim()) : [];
  for (let start = 0; start < noteLines.length; start += WALK_NOTE_LINES) {
    heading(start === 0 ? `${title} — Walk notes` : `${title} — Walk notes, continued`)
      .addText(xmlText(noteLines.slice(start, start + WALK_NOTE_LINES).join("\n")),
        { x: 0.5, y: 1, w: 12.33, h: 6, fontSize: 12, valign: "top" });
  }
  // Each Node takes the room its note needs. The plan slides carry no notes,
  // so this is the one place to read them.
  let slide: ReturnType<typeof heading> | null = null;
  let y = SLIDE_BOTTOM;
  for (const node of nodes) {
    const name = [node.name, node.category, node.plan, node.page && `Page ${node.page}`].filter(Boolean).join(" · ");
    const place = [node.building, node.wing, node.floor, node.location].filter(Boolean).join(" · ");
    const lines = [...(place ? [place] : []), ...(node.notes ? textLines(node.notes) : [])];
    for (let first = true; first || lines.length; first = false) {
      const least = 0.33 + Math.min(lines.length, 3) * NOTE_LINE;
      if (!slide || y + least > SLIDE_BOTTOM) {
        slide = heading(`${title} — Node summary`);
        y = 1;
      }
      const here = lines.splice(0, Math.max(1, Math.floor((SLIDE_BOTTOM - y - 0.33) / NOTE_LINE)));
      slide.addText(xmlText(first ? name : `${node.name}, continued`),
        { x: 0.5, y, w: 12.33, h: 0.32, fontSize: 15, bold: true, fit: "shrink" });
      if (here.length) {
        slide.addText(xmlText(here.join("\n")),
          { x: 0.5, y: y + 0.33, w: 12.33, h: here.length * NOTE_LINE, fontSize: 12, margin: [0, 7, 0, 7], valign: "top" });
      }
      y += 0.33 + here.length * NOTE_LINE + 0.2;
      if (lines.length) y = SLIDE_BOTTOM;
    }
  }
  // Each Node with photos gets slides of them, after the summary (#844).
  for (const node of nodes) {
    const shown = node.id ? photos.get(node.id) ?? [] : [];
    const missing = node.id ? photosLeftOut.get(node.id) ?? 0 : 0;
    if (shown.length === 0 && missing === 0) continue;
    let slide = heading(`${node.name} — Photos`);
    for (let start = 0; start < shown.length; start += PHOTOS_PER_SLIDE) {
      if (start > 0) slide = heading(`${node.name}, continued — Photos`);
      const here = shown.slice(start, start + PHOTOS_PER_SLIDE);
      const last = start + PHOTOS_PER_SLIDE >= shown.length;
      const columns = here.length === 1 ? 1 : 2;
      const rows = Math.max(1, Math.ceil(here.length / columns));
      const cellW = (12.33 - (columns - 1) * 0.25) / columns;
      const cellH = (missing && last ? 5.6 : 6.1) / rows - (rows - 1) * 0.125;
      here.forEach((photo, index) => {
        const scale = Math.min(cellW / photo.width, cellH / photo.height);
        const w = photo.width * scale;
        const h = photo.height * scale;
        const x = 0.5 + (index % columns) * (cellW + 0.25) + (cellW - w) / 2;
        const y = 1 + Math.floor(index / columns) * (cellH + 0.25) + (cellH - h) / 2;
        slide.addImage({ data: photo.data, x, y, w, h, altText: xmlText(`${node.name} photo ${start + index + 1}`) });
      });
    }
    if (missing) {
      slide.addText(xmlText(missing === 1 ? "1 more photo is not in this file." : `${missing} more photos are not in this file.`),
        { x: 0.5, y: 6.75, w: 12.33, h: 0.4, fontSize: 12 });
    }
  }
  if (!plans.length && !nodes.length && !noteLines.length) heading(title);
  const output = await deck.write({ outputType: "arraybuffer", compression: true });
  return new Uint8Array(output as ArrayBuffer);
}

function base64(bytes: Uint8Array) {
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

/** A JPEG from node-photo-export.ts, as a slide picture. */
export function photoSlideImage(photo: { jpeg: Uint8Array; width: number; height: number }): NodeSlidePhoto {
  return { data: `data:image/jpeg;base64,${base64(photo.jpeg)}`, width: photo.width, height: photo.height };
}

export async function renderPowerPointPlan(pdf: Blob, title: string): Promise<PlanSlide[]> {
  const { pdfjs } = await import("react-pdf");
  const { pdfjsFontOptions, pdfWorkerUrl } = await import("./pdfjs-assets");
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const task = pdfjs.getDocument({ ...pdfjsFontOptions, data: new Uint8Array(await pdf.arrayBuffer()) });
  try {
    const source = await task.promise;
    const slides: PlanSlide[] = [];
    for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber++) {
      const page = await source.getPage(pageNumber);
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 1800 / Math.max(natural.width, natural.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      await page.render({ canvas, viewport }).promise;
      slides.push({ title: `${title} · Page ${pageNumber}`, data: canvas.toDataURL("image/jpeg", 0.85), width: canvas.width, height: canvas.height });
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
    }
    return slides;
  } finally {
    await task.destroy();
  }
}

export async function renderPowerPointImage(url: string, title: string, heic: boolean): Promise<PlanSlide> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not open ${title}.`);
  let source: HTMLCanvasElement | ImageBitmap;
  if (heic) {
    const { default: decode } = await import("heic-decode");
    const decoded = await decode({ buffer: new Uint8Array(await response.arrayBuffer()) });
    const canvas = document.createElement("canvas");
    canvas.width = decoded.width;
    canvas.height = decoded.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable.");
    context.putImageData(new ImageData(new Uint8ClampedArray(decoded.data), decoded.width, decoded.height), 0, 0);
    source = canvas;
  } else {
    source = await createImageBitmap(await response.blob());
  }
  try {
    const scale = Math.min(1, 1800 / Math.max(source.width, source.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas is unavailable.");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    return { title, data: canvas.toDataURL("image/jpeg", 0.85), width: canvas.width, height: canvas.height };
  } finally {
    if ("close" in source) source.close();
    else { source.width = 0; source.height = 0; }
  }
}
