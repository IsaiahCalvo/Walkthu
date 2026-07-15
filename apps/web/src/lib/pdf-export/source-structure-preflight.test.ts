import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { PDF_EXPORT_LIMITS } from "./limits";
import { enforcePdfSourceStructureLimits } from "./source-structure-preflight";

function bytes(parts: Array<string | Uint8Array>): Uint8Array {
  const encoded = parts.map((part) =>
    typeof part === "string" ? new TextEncoder().encode(part) : part,
  );
  const output = new Uint8Array(
    encoded.reduce((sum, part) => sum + part.byteLength, 0),
  );
  let offset = 0;
  for (const part of encoded) {
    output.set(part, offset);
    offset += part.byteLength;
  }
  return output;
}

function structuralStream(
  dictionary: string,
  streamBytes = new Uint8Array(),
): Uint8Array {
  return bytes([
    "%PDF-1.7\n1 0 obj\n<< ",
    dictionary,
    ` /Length ${streamBytes.byteLength} >>\nstream\n`,
    streamBytes,
    "\nendstream\nendobj\n%%EOF",
  ]);
}

describe("enforcePdfSourceStructureLimits", () => {
  it("cannot bypass ObjStm limits with comments or escaped names", async () => {
    const source = structuralStream(
      `/Ty#70e % type comment\n /Obj#53tm /#4E % count comment\n ${PDF_EXPORT_LIMITS.maxDeclaredObjectStreamObjects + 1}`,
    );
    await expect(enforcePdfSourceStructureLimits(source)).rejects.toThrow(
      /too many compressed objects/i,
    );
  });

  it("bounds cumulative decoded Flate structural bytes", async () => {
    const expanded = new Uint8Array(
      PDF_EXPORT_LIMITS.maxDecodedStructuralBytes + 1,
    );
    const compressed = new Uint8Array(deflateSync(expanded));
    const source = structuralStream(
      "/Type /ObjStm /N 1 /Filter /FlateDecode",
      compressed,
    );
    await expect(enforcePdfSourceStructureLimits(source)).rejects.toThrow(
      /expands structural streams/i,
    );
  });

  it("rejects huge xref Size and overlapping Index entry counts", async () => {
    await expect(enforcePdfSourceStructureLimits(new TextEncoder().encode(
      `%PDF-1.7\ntrailer << /Size ${PDF_EXPORT_LIMITS.maxXrefEntries + 1} >>\n%%EOF`,
    ))).rejects.toThrow(/too many xref entries/i);

    await expect(enforcePdfSourceStructureLimits(structuralStream(
      `/Type /XRef /Size ${PDF_EXPORT_LIMITS.maxXrefEntries} /Index [0 40000 0 40000]`,
    ))).rejects.toThrow(/too many xref entries/i);
  });

  it("rejects excessive direct plus compressed indirect objects", async () => {
    const declarations = Array.from(
      { length: PDF_EXPORT_LIMITS.maxIndirectObjects - 1 },
      (_value, index) => `${index + 1} 0 obj null endobj\n`,
    ).join("");
    const source = bytes([
      "%PDF-1.7\n",
      declarations,
      `${PDF_EXPORT_LIMITS.maxIndirectObjects} 0 obj << /Type /ObjStm /N 2 /Length 0 >>\nstream\nendstream\nendobj\n%%EOF`,
    ]);
    await expect(enforcePdfSourceStructureLimits(source)).rejects.toThrow(
      /too many indirect objects/i,
    );
  });

  it("rejects unsupported filters and indirect structural lengths", async () => {
    await expect(enforcePdfSourceStructureLimits(structuralStream(
      "/Type /ObjStm /N 1 /Filter /LZWDecode",
    ))).rejects.toThrow(/filter.*cannot be preflighted/i);

    const indirectLength = new TextEncoder().encode(
      "%PDF-1.7\n1 0 obj << /Type /ObjStm /N 1 /Length 2 0 R >>\nstream\nx\nendstream\nendobj\n2 0 obj 1 endobj\n%%EOF",
    );
    await expect(enforcePdfSourceStructureLimits(indirectLength)).rejects.toThrow(
      /indirect structural stream length/i,
    );

    await expect(enforcePdfSourceStructureLimits(new TextEncoder().encode(
      "%PDF-1.7\n1 0 obj << /Type /ObjStm /N 1 /First 2 0 R /Length 0 >>\nstream\nendstream\nendobj\n%%EOF",
    ))).rejects.toThrow(/indirect object-stream metadata/i);

    await expect(enforcePdfSourceStructureLimits(new TextEncoder().encode(
      "%PDF-1.7\n1 0 obj << /Type /XRef /Size 1 /W 2 0 R /Length 0 >>\nstream\nendstream\nendobj\n%%EOF",
    ))).rejects.toThrow(/indirect xref metadata/i);

    await expect(enforcePdfSourceStructureLimits(new TextEncoder().encode(
      "%PDF-1.7\n1 0 obj << /Type 2 0 R /Length 0 >>\nstream\nendstream\nendobj\n2 0 obj /ObjStm endobj\n%%EOF",
    ))).rejects.toThrow(/indirect stream type/i);
  });

  it("preserves ordinary pdf-lib ObjStm and XRef streams", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([200, 400]);
    const source = await doc.save({ useObjectStreams: true });
    await expect(enforcePdfSourceStructureLimits(source)).resolves.toBeUndefined();
  });
});
