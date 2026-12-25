/** Cuts what is under each box out of the PDF for good. Throws when it can't: never send the file then. */
export function cutRedactions(
  pdf: Uint8Array,
  pages: readonly { pageNumber: number; boxes: readonly { x: number; y: number; width: number; height: number }[] }[],
  options?: { createEngine?: () => Promise<unknown> },
): Promise<Uint8Array>;
