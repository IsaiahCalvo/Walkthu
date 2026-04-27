// Type shim for `heic-decode` (no published types as of v2.1.0).
// The package's CommonJS export is a function; under ESM/Webpack/TS,
// `await import("heic-decode")` yields `{ default: <fn>, all: <fn> }`.
declare module "heic-decode" {
  export type DecodedImage = {
    width: number;
    height: number;
    /** RGBA pixel data, length = width * height * 4. */
    data: Uint8ClampedArray | Uint8Array;
  };

  export type DecodeInput = {
    /** Raw HEIC bytes. */
    buffer: Uint8Array;
  };

  /** Decode the primary image from a HEIC buffer. */
  function decode(input: DecodeInput): Promise<DecodedImage>;

  /** Decode every image in a HEIC buffer (sequences, multi-image). */
  export function all(input: DecodeInput): Promise<DecodedImage[]>;

  export default decode;
}
