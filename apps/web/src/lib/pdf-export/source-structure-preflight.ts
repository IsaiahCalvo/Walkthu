import { PdfExportError } from "./errors";
import { PDF_EXPORT_LIMITS } from "./limits";

type Token = {
  kind:
    | "arrayEnd"
    | "arrayStart"
    | "dictEnd"
    | "dictStart"
    | "keyword"
    | "name"
    | "number"
    | "string";
  value?: string | number;
  start: number;
  end: number;
};

type PdfValue =
  | null
  | boolean
  | number
  | string
  | PdfValue[]
  | Map<string, PdfValue>
  | { ref: [number, number] };

const ENDSTREAM = new TextEncoder().encode("endstream");

function isWhitespace(byte: number): boolean {
  return byte === 0 || byte === 9 || byte === 10 || byte === 12 || byte === 13 || byte === 32;
}

function isDelimiter(byte: number): boolean {
  return (
    isWhitespace(byte) ||
    byte === 0x25 || // %
    byte === 0x28 || // (
    byte === 0x29 || // )
    byte === 0x2f || // /
    byte === 0x3c || // <
    byte === 0x3e || // >
    byte === 0x5b || // [
    byte === 0x5d || // ]
    byte === 0x7b || // {
    byte === 0x7d // }
  );
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  let value = "";
  for (let index = start; index < end; index += 1) {
    value += String.fromCharCode(bytes[index]!);
  }
  return value;
}

function decodeName(bytes: Uint8Array, start: number, end: number): string {
  let value = "";
  for (let index = start; index < end; index += 1) {
    if (
      bytes[index] === 0x23 &&
      index + 2 < end &&
      /^[0-9a-f]{2}$/i.test(ascii(bytes, index + 1, index + 3))
    ) {
      value += String.fromCharCode(
        Number.parseInt(ascii(bytes, index + 1, index + 3), 16),
      );
      index += 2;
    } else {
      value += String.fromCharCode(bytes[index]!);
    }
  }
  return value;
}

class PdfLexer {
  position = 0;
  tokens = 0;

  constructor(private readonly bytes: Uint8Array) {}

  next(): Token | null {
    this.skipWhitespaceAndComments();
    if (this.position >= this.bytes.length) return null;
    this.tokens += 1;
    if (this.tokens > 1_000_000) {
      throw new PdfExportError("The source PDF structure is too complex to inspect safely.");
    }

    const start = this.position;
    const byte = this.bytes[this.position]!;
    const nextByte = this.bytes[this.position + 1];
    if (byte === 0x3c && nextByte === 0x3c) {
      this.position += 2;
      return { kind: "dictStart", start, end: this.position };
    }
    if (byte === 0x3e && nextByte === 0x3e) {
      this.position += 2;
      return { kind: "dictEnd", start, end: this.position };
    }
    if (byte === 0x5b || byte === 0x5d) {
      this.position += 1;
      return {
        kind: byte === 0x5b ? "arrayStart" : "arrayEnd",
        start,
        end: this.position,
      };
    }
    if (byte === 0x28) return this.skipLiteralString();
    if (byte === 0x3c) return this.skipHexString();
    if (byte === 0x2f) {
      this.position += 1;
      const nameStart = this.position;
      while (
        this.position < this.bytes.length &&
        !isDelimiter(this.bytes[this.position]!)
      ) {
        this.position += 1;
      }
      return {
        kind: "name",
        value: decodeName(this.bytes, nameStart, this.position),
        start,
        end: this.position,
      };
    }

    while (
      this.position < this.bytes.length &&
      !isDelimiter(this.bytes[this.position]!)
    ) {
      this.position += 1;
    }
    if (this.position === start) {
      this.position += 1;
      return { kind: "keyword", value: String.fromCharCode(byte), start, end: this.position };
    }
    const raw = ascii(this.bytes, start, this.position);
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(raw)) {
      return { kind: "number", value: Number(raw), start, end: this.position };
    }
    return { kind: "keyword", value: raw, start, end: this.position };
  }

  private skipWhitespaceAndComments(): void {
    while (this.position < this.bytes.length) {
      if (isWhitespace(this.bytes[this.position]!)) {
        this.position += 1;
        continue;
      }
      if (this.bytes[this.position] !== 0x25) return;
      while (
        this.position < this.bytes.length &&
        this.bytes[this.position] !== 0x0a &&
        this.bytes[this.position] !== 0x0d
      ) {
        this.position += 1;
      }
    }
  }

  private skipLiteralString(): Token {
    const start = this.position;
    this.position += 1;
    let depth = 1;
    while (this.position < this.bytes.length && depth > 0) {
      const byte = this.bytes[this.position++]!;
      if (byte === 0x5c) {
        if (this.position < this.bytes.length) {
          if (
            this.bytes[this.position] === 0x0d &&
            this.bytes[this.position + 1] === 0x0a
          ) {
            this.position += 2;
          } else {
            this.position += 1;
          }
        }
      } else if (byte === 0x28) {
        depth += 1;
      } else if (byte === 0x29) {
        depth -= 1;
      }
    }
    if (depth !== 0) {
      throw new PdfExportError("The source PDF has an unterminated string.");
    }
    return { kind: "string", start, end: this.position };
  }

  private skipHexString(): Token {
    const start = this.position;
    this.position += 1;
    while (
      this.position < this.bytes.length &&
      this.bytes[this.position] !== 0x3e
    ) {
      this.position += 1;
    }
    if (this.position >= this.bytes.length) {
      throw new PdfExportError("The source PDF has an unterminated hex string.");
    }
    this.position += 1;
    return { kind: "string", start, end: this.position };
  }
}

function parseValue(lexer: PdfLexer, depth = 0): PdfValue {
  if (depth > 64) {
    throw new PdfExportError("The source PDF structure is nested too deeply.");
  }
  const token = lexer.next();
  if (!token) throw new PdfExportError("The source PDF structure is incomplete.");
  if (token.kind === "number") {
    const afterNumber = lexer.position;
    const generation = lexer.next();
    const reference = lexer.next();
    if (
      generation?.kind === "number" &&
      Number.isInteger(generation.value) &&
      reference?.kind === "keyword" &&
      reference.value === "R"
    ) {
      return { ref: [Number(token.value), Number(generation.value)] };
    }
    lexer.position = afterNumber;
    return Number(token.value);
  }
  if (token.kind === "name") return String(token.value);
  if (token.kind === "string") return "string";
  if (token.kind === "keyword") {
    if (token.value === "null") return null;
    if (token.value === "true") return true;
    if (token.value === "false") return false;
    return String(token.value);
  }
  if (token.kind === "arrayStart") {
    const values: PdfValue[] = [];
    while (true) {
      const before = lexer.position;
      const next = lexer.next();
      if (!next) throw new PdfExportError("The source PDF has an unterminated array.");
      if (next.kind === "arrayEnd") return values;
      lexer.position = before;
      values.push(parseValue(lexer, depth + 1));
      if (values.length > PDF_EXPORT_LIMITS.maxXrefEntries * 2) {
        throw new PdfExportError("The source PDF contains an oversized array.");
      }
    }
  }
  if (token.kind === "dictStart") return parseDictionary(lexer, depth + 1);
  throw new PdfExportError("The source PDF dictionary contains invalid data.");
}

function parseDictionary(lexer: PdfLexer, depth = 0): Map<string, PdfValue> {
  const dictionary = new Map<string, PdfValue>();
  while (true) {
    const token = lexer.next();
    if (!token) throw new PdfExportError("The source PDF has an unterminated dictionary.");
    if (token.kind === "dictEnd") return dictionary;
    if (token.kind !== "name") {
      throw new PdfExportError("The source PDF dictionary contains an invalid key.");
    }
    dictionary.set(String(token.value), parseValue(lexer, depth + 1));
  }
}

function directInteger(value: PdfValue | undefined): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

function isReference(value: PdfValue | undefined): boolean {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) && "ref" in value);
}

function enforceXrefBounds(dictionary: Map<string, PdfValue>): number {
  const sizeValue = dictionary.get("Size");
  const size = directInteger(sizeValue);
  if (size === null) {
    if (isReference(sizeValue)) {
      throw new PdfExportError("The source PDF uses indirect xref metadata that cannot be preflighted safely.");
    }
    throw new PdfExportError("The source PDF has invalid xref metadata.");
  }
  if (size > PDF_EXPORT_LIMITS.maxXrefEntries) {
    throw new PdfExportError("The source PDF declares too many xref entries to export safely.");
  }

  const indexValue = dictionary.get("Index");
  if (indexValue === undefined) return size;
  if (isReference(indexValue)) {
    throw new PdfExportError("The source PDF uses indirect xref index metadata that cannot be preflighted safely.");
  }
  if (!Array.isArray(indexValue) || indexValue.length % 2 !== 0) {
    throw new PdfExportError("The source PDF has invalid xref index metadata.");
  }
  let entries = 0;
  for (let index = 0; index < indexValue.length; index += 2) {
    const first = directInteger(indexValue[index]);
    const count = directInteger(indexValue[index + 1]);
    if (first === null || count === null || first + count > size) {
      throw new PdfExportError("The source PDF has invalid xref index metadata.");
    }
    entries += count;
    if (entries > PDF_EXPORT_LIMITS.maxXrefEntries) {
      throw new PdfExportError("The source PDF declares too many xref entries to export safely.");
    }
  }
  return entries;
}

function directIntegerArray(value: PdfValue | undefined): number[] | null {
  if (!Array.isArray(value)) return null;
  const integers = value.map(directInteger);
  return integers.every((entry): entry is number => entry !== null)
    ? integers
    : null;
}

function structuralFilter(dictionary: Map<string, PdfValue>): "flate" | "none" {
  const filter = dictionary.get("Filter");
  if (filter === undefined) return "none";
  const filters = Array.isArray(filter) ? filter : [filter];
  if (filters.length !== 1 || filters[0] !== "FlateDecode") {
    throw new PdfExportError("The source PDF uses a structural stream filter that cannot be preflighted safely.");
  }
  const decodeParameters = dictionary.get("DecodeParms");
  if (decodeParameters !== undefined && decodeParameters !== null) {
    throw new PdfExportError("The source PDF uses structural decode parameters that cannot be preflighted safely.");
  }
  return "flate";
}

function streamStart(bytes: Uint8Array, afterKeyword: number): number | null {
  if (bytes[afterKeyword] === 0x0d && bytes[afterKeyword + 1] === 0x0a) {
    return afterKeyword + 2;
  }
  if (bytes[afterKeyword] === 0x0a || bytes[afterKeyword] === 0x0d) {
    return afterKeyword + 1;
  }
  return null;
}

function findEndstream(bytes: Uint8Array, start: number): number | null {
  outer: for (let index = start; index <= bytes.length - ENDSTREAM.length; index += 1) {
    for (let offset = 0; offset < ENDSTREAM.length; offset += 1) {
      if (bytes[index + offset] !== ENDSTREAM[offset]) continue outer;
    }
    const before = index === 0 ? 0x20 : bytes[index - 1]!;
    const after = bytes[index + ENDSTREAM.length] ?? 0x20;
    if (isWhitespace(before) && (isWhitespace(after) || isDelimiter(after))) return index;
  }
  return null;
}

async function decodedStructuralLength(
  bytes: Uint8Array,
  filter: "flate" | "none",
  remaining: number,
): Promise<number> {
  if (filter === "none") {
    if (bytes.byteLength > remaining) {
      throw new PdfExportError("The source PDF expands structural streams beyond the safe limit.");
    }
    return bytes.byteLength;
  }
  if (typeof DecompressionStream === "undefined") {
    throw new PdfExportError("This browser cannot safely inspect compressed PDF structure.");
  }
  const decompressor = new DecompressionStream("deflate");
  const writer = decompressor.writable.getWriter();
  const compressedBytes = new Uint8Array(bytes);
  const write = writer.write(compressedBytes).then(() => writer.close());
  const reader = decompressor.readable.getReader();
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        await write;
        return total;
      }
      total += value.byteLength;
      if (total > remaining) {
        await reader.cancel().catch(() => {});
        throw new PdfExportError("The source PDF expands structural streams beyond the safe limit.");
      }
    }
  } catch (error) {
    await write.catch(() => {});
    if (error instanceof PdfExportError) throw error;
    throw new PdfExportError("The source PDF contains an unreadable compressed structural stream.");
  } finally {
    reader.releaseLock();
    writer.releaseLock();
  }
}

/** Preflight structural expansion before pdf-lib receives the source bytes. */
export async function enforcePdfSourceStructureLimits(
  sourceBytes: Uint8Array,
): Promise<void> {
  const lexer = new PdfLexer(sourceBytes);
  let indirectObjects = 0;
  let declaredObjectStreamObjects = 0;
  let decodedStructuralBytes = 0;

  while (true) {
    const token = lexer.next();
    if (!token) break;

    if (token.kind === "keyword" && token.value === "trailer") {
      const dictionaryStart = lexer.next();
      if (dictionaryStart?.kind !== "dictStart") {
        throw new PdfExportError("The source PDF has invalid trailer metadata.");
      }
      enforceXrefBounds(parseDictionary(lexer));
      continue;
    }

    if (token.kind !== "number" || !Number.isInteger(token.value)) continue;
    const afterFirst = lexer.position;
    const generation = lexer.next();
    const objectKeyword = lexer.next();
    if (
      generation?.kind !== "number" ||
      !Number.isInteger(generation.value) ||
      objectKeyword?.kind !== "keyword" ||
      objectKeyword.value !== "obj"
    ) {
      lexer.position = afterFirst;
      continue;
    }

    indirectObjects += 1;
    if (
      indirectObjects + declaredObjectStreamObjects >
      PDF_EXPORT_LIMITS.maxIndirectObjects
    ) {
      throw new PdfExportError("The source PDF contains too many indirect objects to export safely.");
    }

    const objectValueStart = lexer.position;
    const firstObjectToken = lexer.next();
    let dictionary: Map<string, PdfValue> | null = null;
    if (firstObjectToken?.kind === "dictStart") {
      dictionary = parseDictionary(lexer);
    } else {
      lexer.position = objectValueStart;
    }

    const type = dictionary?.get("Type");
    const structural = type === "ObjStm" || type === "XRef";
    const xrefEntries =
      type === "XRef" && dictionary ? enforceXrefBounds(dictionary) : null;
    if (type === "ObjStm" && dictionary) {
      const countValue = dictionary.get("N");
      const count = directInteger(countValue);
      if (count === null) {
        throw new PdfExportError(
          isReference(countValue)
            ? "The source PDF uses indirect object-stream metadata that cannot be preflighted safely."
            : "The source PDF has invalid object-stream metadata.",
        );
      }
      declaredObjectStreamObjects += count;
      if (declaredObjectStreamObjects > PDF_EXPORT_LIMITS.maxDeclaredObjectStreamObjects) {
        throw new PdfExportError("The source PDF declares too many compressed objects to export safely.");
      }
      if (
        indirectObjects + declaredObjectStreamObjects >
        PDF_EXPORT_LIMITS.maxIndirectObjects
      ) {
        throw new PdfExportError("The source PDF contains too many indirect objects to export safely.");
      }
    }

    if (!dictionary) continue;
    const afterDictionary = lexer.position;
    const streamKeyword = lexer.next();
    if (streamKeyword?.kind !== "keyword" || streamKeyword.value !== "stream") {
      lexer.position = afterDictionary;
      continue;
    }
    if (isReference(type)) {
      throw new PdfExportError(
        "The source PDF uses an indirect stream type that cannot be preflighted safely.",
      );
    }
    const start = streamStart(sourceBytes, streamKeyword.end);
    if (start === null) {
      if (structural) throw new PdfExportError("The source PDF has invalid structural stream framing.");
      continue;
    }
    const lengthValue = dictionary.get("Length");
    const length = directInteger(lengthValue);
    if (structural && length === null) {
      throw new PdfExportError(
        isReference(lengthValue)
          ? "The source PDF uses an indirect structural stream length that cannot be preflighted safely."
          : "The source PDF has invalid structural stream length metadata.",
      );
    }
    const end = length === null ? findEndstream(sourceBytes, start) : start + length;
    if (end === null || end < start || end > sourceBytes.length) {
      if (structural) throw new PdfExportError("The source PDF has invalid structural stream bounds.");
      continue;
    }
    if (structural && dictionary) {
      const endLexer = new PdfLexer(sourceBytes);
      endLexer.position = end;
      const endToken = endLexer.next();
      if (endToken?.kind !== "keyword" || endToken.value !== "endstream") {
        throw new PdfExportError("The source PDF has invalid structural stream bounds.");
      }
      const decoded = await decodedStructuralLength(
        sourceBytes.subarray(start, end),
        structuralFilter(dictionary),
        PDF_EXPORT_LIMITS.maxDecodedStructuralBytes - decodedStructuralBytes,
      );
      decodedStructuralBytes += decoded;
      if (type === "ObjStm") {
        const firstValue = dictionary.get("First");
        const first = directInteger(firstValue);
        if (first === null) {
          throw new PdfExportError(
            isReference(firstValue)
              ? "The source PDF uses indirect object-stream metadata that cannot be preflighted safely."
              : "The source PDF has invalid object-stream metadata.",
          );
        }
        if (first > decoded) {
          throw new PdfExportError("The source PDF has invalid object-stream bounds.");
        }
      } else if (type === "XRef") {
        const widthsValue = dictionary.get("W");
        if (isReference(widthsValue)) {
          throw new PdfExportError("The source PDF uses indirect xref metadata that cannot be preflighted safely.");
        }
        const widths = directIntegerArray(widthsValue);
        if (!widths || widths.length !== 3) {
          throw new PdfExportError("The source PDF has invalid xref width metadata.");
        }
        const rowBytes = widths.reduce((sum, width) => sum + width, 0);
        if (rowBytes < 1 || rowBytes > 32 || xrefEntries === null) {
          throw new PdfExportError("The source PDF has invalid xref width metadata.");
        }
        if (decoded !== rowBytes * xrefEntries) {
          throw new PdfExportError("The source PDF has invalid decoded xref bounds.");
        }
      }
    }
    const endstream = length === null ? end : findEndstream(sourceBytes, end);
    lexer.position = endstream === null ? end : endstream + ENDSTREAM.length;
  }
}
