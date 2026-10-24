export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildSampleFloorPlanPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [7 0 R] /DA (/F1 12 Tf 0 g) /DR << /Font << /F1 4 0 R >> >> >> >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R /Annots [6 0 R 7 0 R] >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length 771 >>
stream
0.08 w
0 0 0 RG
72 72 m 720 72 l 720 540 l 72 540 l h S
2 w
108 108 m 684 108 l 684 504 l 108 504 l h S
1.5 w
108 306 m 310 306 l S
382 306 m 684 306 l S
396 108 m 396 306 l S
396 378 m 396 504 l S
250 306 m 250 504 l S
540 306 m 540 504 l S
0.75 w
108 240 m 162 240 l S
162 240 m 162 306 l S
650 108 m 650 170 l S
650 170 m 684 170 l S
310 306 m 310 250 l S
310 250 366 250 366 306 c S
396 378 m 452 378 l S
452 378 452 322 396 322 c S
250 504 m 306 504 l S
306 504 306 448 250 448 c S
540 306 m 596 306 l S
596 306 596 362 540 362 c S
0.5 w
140 465 m 215 465 l S
140 455 m 215 455 l S
565 465 m 640 465 l S
565 455 m 640 455 l S
BT
/F1 16 Tf
120 520 Td (EmbedPDF Sample Floor Plan) Tj
/F1 10 Tf
0 -18 Td (Local dev file - used only to verify the embedded PDF engine.) Tj
ET
endstream`,
    "<< /Type /Annot /Subtype /Link /Rect [120 480 300 500] /Border [0 0 1] /A << /S /URI /URI (https://example.com/) >> >>",
    "<< /Type /Annot /Subtype /Widget /FT /Tx /T (parityField) /TU (Native PDF form field) /Rect [120 440 300 470] /P 3 0 R /DA (/F1 12 Tf 0 g) /V () /F 4 >>",
  ];

  const parts = ["%PDF-1.7\n"];
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(parts.join("").length);
    parts.push(`${index + 1} 0 obj\n${object}\nendobj\n`);
  }
  const xrefOffset = parts.join("").length;
  parts.push(`xref\n0 ${objects.length + 1}\n`);
  parts.push("0000000000 65535 f \n");
  for (let index = 1; index < offsets.length; index += 1) {
    parts.push(`${String(offsets[index]).padStart(10, "0")} 00000 n \n`);
  }
  parts.push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  return new TextEncoder().encode(parts.join(""));
}

function pdfHeaders(length: number) {
  return {
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "Content-Disposition": 'inline; filename="embedpdf-sample-floor-plan.pdf"',
    "Content-Length": String(length),
    "Content-Type": "application/pdf",
  };
}

export async function GET(): Promise<Response> {
  if (process.env.NODE_ENV === "production") {
    return new Response("disabled in production", { status: 403 });
  }

  const pdf = buildSampleFloorPlanPdf();
  return new Response(pdf, {
    status: 200,
    headers: pdfHeaders(pdf.byteLength),
  });
}

export async function HEAD(): Promise<Response> {
  if (process.env.NODE_ENV === "production") {
    return new Response(null, { status: 403 });
  }

  const pdf = buildSampleFloorPlanPdf();
  return new Response(null, {
    status: 200,
    headers: pdfHeaders(pdf.byteLength),
  });
}
