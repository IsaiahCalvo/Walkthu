export type PageFarDraw = {
  promise: Promise<{ bitmap: ImageBitmap; blob: Blob | null } | null>;
  cancel: () => void;
};

export type PageFarDraws = {
  /** The small picture kept now. */
  preview: (doc: object, index: number) => { canvas: HTMLCanvasElement; scale: number } | null | undefined;
  canDraw: (doc: object, index: number) => boolean;
  draw: (
    doc: object,
    index: number,
    options: {
      scale: number;
      /** Degrees added to the page's own turn. */
      rotation?: number;
      kind?: "fill" | "sharpen" | "prefetch";
      rank?: () => number;
      annotations?: boolean;
    },
  ) => PageFarDraw;
};

export function setPageFarDraws(doc: object, api: PageFarDraws | null): void;
export function getPageFarDraws(doc: object): PageFarDraws | null;
