// Walkthru's types for Survey's lightInkPictures.js (copied byte for byte; see README.md).
export declare const LIGHT_INK: string;
export declare function isBlackInk(data: Uint8ClampedArray): boolean;
export declare function useLightInkPictures(): (mark: { src?: string } | null | undefined) => { href: string } | undefined;
