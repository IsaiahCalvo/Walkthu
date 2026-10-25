// Browser-only helpers for the free tools: canvas image codec, pdf.js page
// rendering, image preparation and saving files.
import {getPdfjs as loadPdfjs} from '../../floor-rail-pdf';
import { ToolError } from './errors.js';
import { qpdfRunner } from './qpdf.js';
import { jpegInfo } from './jpeg.js';

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export async function canvasToBytes(canvas, type, quality) {
  const blob = canvas.convertToBlob
    ? await canvas.convertToBlob({ type, quality })
    : await new Promise((res) => canvas.toBlob(res, type, quality));
  if (!blob) throw new ToolError('This device ran out of memory making the image.');
  return new Uint8Array(await blob.arrayBuffer());
}

function releaseCanvas(c) {
  c.width = 0;
  c.height = 0;
}

// A JPEG of `width` x `height` decoded at no less than `want` pixels wide:
// the browser's ImageDecoder can decode at 1/8, 2/8 ... of full size and skips
// most of the work for a small one. (It rounds a size it is asked for down to
// one of those, so ask for the one at or above what is needed.) Resolves to a
// VideoFrame to draw and close, or null when this browser has no ImageDecoder
// or can't read the JPEG.
async function decodeJpegNear(bytes, width, height, want) {
  if (typeof ImageDecoder === 'undefined') return null;
  const eighths = Math.ceil((8 * want) / width);
  const size = eighths < 8 ? { desiredWidth: Math.ceil((width * eighths) / 8), desiredHeight: Math.ceil((height * eighths) / 8) } : {};
  let decoder;
  try {
    // pdf.js ignores colour profiles inside a JPEG, so this does too.
    decoder = new ImageDecoder({ data: bytes, type: 'image/jpeg', colorSpaceConversion: 'none', ...size });
    return (await decoder.decode()).image;
  } catch {
    return null;
  } finally {
    decoder?.close();
  }
}

export const canvasCodec = {
  async reencode(input, { width, height, quality, maxSide }) {
    let source;
    if (input.kind === 'jpeg') {
      // A JPEG whose own size doesn't match the PDF's is left alone.
      const info = jpegInfo(input.bytes);
      if (!info || info.width !== width || info.height !== height || info.orientation !== 1) return null;
      const scale = Math.min(1, maxSide / Math.max(width, height));
      // Decoded at twice the new size or more, so the final shrink keeps the
      // crispness a full-size decode gave (a 1/8-style decode alone is softer).
      source = await decodeJpegNear(input.bytes, width, height, Math.round(width * scale * 2))
        || await createImageBitmap(new Blob([input.bytes], { type: 'image/jpeg' }), { imageOrientation: 'none' });
    } else {
      const rgba = new Uint8ClampedArray(width * height * 4);
      const px = input.pixels;
      for (let i = 0, j = 0; i < width * height; i += 1, j += input.components) {
        const o = i * 4;
        if (input.components === 3) {
          rgba[o] = px[j]; rgba[o + 1] = px[j + 1]; rgba[o + 2] = px[j + 2];
        } else {
          rgba[o] = rgba[o + 1] = rgba[o + 2] = px[j];
        }
        rgba[o + 3] = 255;
      }
      source = await createImageBitmap(new ImageData(rgba, width, height));
    }
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    source.close();
    const bytes = await canvasToBytes(c, 'image/jpeg', quality);
    releaseCanvas(c);
    return { bytes, width: w, height: h };
  },
};

export async function openPdfjs(bytes) {
  const pdfjs = await loadPdfjs();
  // pdf.js takes ownership of the buffer it is given, so it would need a copy
  // of the whole file. Hand it only the parts it asks for instead: a 100 MB
  // scan set then sits in memory once, and pdf.js reads just the pages it draws.
  const range = new pdfjs.PDFDataRangeTransport(bytes.length, null);
  range.requestDataRange = (begin, end) => {
    Promise.resolve().then(() => range.onDataRange(begin, bytes.slice(begin, end)));
  };
  return pdfjs.getDocument({
    range, length: bytes.length, disableAutoFetch: true, disableStream: true, isEvalSupported: false,
  }).promise;
}

// Let go of a pdf.js document and what its worker holds. pdf.js 6 moved
// destroy() from the document to its loading task.
export function closePdfjs(doc) {
  return doc?.then((d) => (d.loadingTask || d).destroy?.()).catch(() => {});
}

// Safari stops drawing canvases past ~16.7M pixels, so cap every render there.
export const MAX_PIXELS = 16_000_000;

export async function renderPage(pdf, index, { width, scale, extraRotation = 0 } = {}) {
  const page = await pdf.getPage(index + 1);
  const rotation = (page.rotate + extraRotation) % 360;
  const base = page.getViewport({ scale: 1, rotation });
  let s = scale || width / base.width;
  if (base.width * base.height * s * s > MAX_PIXELS) s = Math.sqrt(MAX_PIXELS / (base.width * base.height));
  const vp = page.getViewport({ scale: s, rotation });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(vp.width));
  canvas.height = Math.max(1, Math.floor(vp.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp, background: 'white' }).promise;
  page.cleanup();
  return canvas;
}

export { releaseCanvas };

// A scanned page (see scanPages.js) drawn straight from its JPEG, at the size
// and turn renderPage would give it; a small picture of a big scan costs a
// fraction of a full decode. Null when this browser has no ImageDecoder; then
// the page is drawn with pdf.js as usual.
export async function renderScan(scan, { width, scale } = {}) {
  if (typeof ImageDecoder === 'undefined') return null;
  const sideways = scan.rotate % 180 !== 0;
  const bw = sideways ? scan.box.height : scan.box.width;
  const bh = sideways ? scan.box.width : scan.box.height;
  let s = scale || width / bw;
  if (bw * bh * s * s > MAX_PIXELS) s = Math.sqrt(MAX_PIXELS / (bw * bh));
  // Same geometry as pdf.js: the canvas is the page size rounded down, and
  // the picture is drawn at the page's exact size.
  const vw = bw * s;
  const vh = bh * s;
  const cw = Math.max(1, Math.floor(vw));
  const ch = Math.max(1, Math.floor(vh));
  const frame = await decodeJpegNear(scan.jpeg, scan.width, scan.height, Math.ceil(scan.box.width * s));
  if (!frame) return null;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, cw, ch);
  ctx.imageSmoothingQuality = 'high';
  if (scan.rotate === 90) { ctx.translate(vw, 0); ctx.rotate(Math.PI / 2); }
  else if (scan.rotate === 180) { ctx.translate(vw, vh); ctx.rotate(Math.PI); }
  else if (scan.rotate === 270) { ctx.translate(0, vh); ctx.rotate(-Math.PI / 2); }
  ctx.drawImage(frame, 0, 0, scan.box.width * s, scan.box.height * s);
  frame.close();
  return canvas;
}

// data: bytes or a Blob.
export function saveFile(data, name, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// qpdf for the password tools; the wasm file is fetched on first use only.
export const runQpdf = qpdfRunner(async () => {
  const [{ default: create }, { default: wasmUrl }] = await Promise.all([
    loadQpdfFactory(),
    Promise.resolve({default:'/pdf-tools/qpdf.wasm'}),
  ]);
  try {
    return await create({ locateFile: () => wasmUrl, noInitialRun: true });
  } catch {
    throw new ToolError('The password tool couldn\'t load. Check your connection and try again.');
  }
});


let qpdfFactoryPromise;
function loadQpdfFactory(){
 if(!qpdfFactoryPromise)qpdfFactoryPromise=new Promise((resolve,reject)=>{
  if(globalThis.WalkthruQpdf){resolve({default:globalThis.WalkthruQpdf});return;}
  const script=document.createElement('script');script.src='/pdf-tools/qpdf.js';script.async=true;
  script.onload=()=>{if(typeof globalThis.WalkthruQpdf==='function')resolve({default:globalThis.WalkthruQpdf});else{qpdfFactoryPromise=null;reject(new ToolError('The password tool could not load.'));}};
  script.onerror=()=>{qpdfFactoryPromise=null;script.remove();reject(new ToolError('The password tool could not load.'));};document.head.append(script);
 });
 return qpdfFactoryPromise;
}
