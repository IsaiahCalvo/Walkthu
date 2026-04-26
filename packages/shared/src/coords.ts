// packages/shared/src/coords.ts
// Pure-TS coordinate math shared between web (react-pdf) and mobile (react-native-pdf).
// Module-purity rule (CONVENTIONS.md): no React, Next, Expo, or RN imports.
// Per D-01: xPct/yPct are fractions in [0..1] (NOT 0..100), rounded to 4 decimal places at persist time.
// Per D-03: rotation is a first-class parameter — case statement covers all four valid rotations.
// Per FND-01 / D-04: function names are toCanonical / fromCanonical.

export type PageRotation = 0 | 90 | 180 | 270;

export type PageRect = {
  width: number;
  height: number;
};

export type PinCoord = {
  pageIndex: number;
  xPct: number;
  yPct: number;
};

export type ToCanonicalInput = {
  pageIndex: number;
  pxX: number;
  pxY: number;
  pageRect: PageRect;
  rotation: PageRotation;
};

export type FromCanonicalInput = {
  coord: PinCoord;
  pageRect: PageRect;
  rotation: PageRotation;
};

export type PixelPoint = { pxX: number; pxY: number };

export function toCanonical(input: ToCanonicalInput): PinCoord {
  assertPageRect(input.pageRect);
  const natural = applyRotationForward(
    input.pxX,
    input.pxY,
    input.pageRect.width,
    input.pageRect.height,
    input.rotation,
  );
  const rawX = natural.x / natural.w;
  const rawY = natural.y / natural.h;
  return {
    pageIndex: input.pageIndex,
    xPct: round4(clampUnit(rawX)),
    yPct: round4(clampUnit(rawY)),
  };
}

export function fromCanonical(input: FromCanonicalInput): PixelPoint {
  assertPageRect(input.pageRect);
  const natW =
    input.rotation === 90 || input.rotation === 270
      ? input.pageRect.height
      : input.pageRect.width;
  const natH =
    input.rotation === 90 || input.rotation === 270
      ? input.pageRect.width
      : input.pageRect.height;
  const nx = input.coord.xPct * natW;
  const ny = input.coord.yPct * natH;
  return applyRotationInverse(nx, ny, natW, natH, input.rotation);
}

function applyRotationForward(
  pxX: number,
  pxY: number,
  w: number,
  h: number,
  rotation: PageRotation,
): { x: number; y: number; w: number; h: number } {
  switch (rotation) {
    case 0:
      return { x: pxX, y: pxY, w, h };
    case 90:
      return { x: pxY, y: w - pxX, w: h, h: w };
    case 180:
      return { x: w - pxX, y: h - pxY, w, h };
    case 270:
      return { x: h - pxY, y: pxX, w: h, h: w };
    default:
      throw new RangeError(`Invalid rotation: ${rotation as number}`);
  }
}

function applyRotationInverse(
  nx: number,
  ny: number,
  natW: number,
  natH: number,
  rotation: PageRotation,
): PixelPoint {
  switch (rotation) {
    case 0:
      return { pxX: nx, pxY: ny };
    case 90:
      return { pxX: natH - ny, pxY: nx };
    case 180:
      return { pxX: natW - nx, pxY: natH - ny };
    case 270:
      return { pxX: ny, pxY: natW - nx };
    default:
      throw new RangeError(`Invalid rotation: ${rotation as number}`);
  }
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function clampUnit(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function assertPageRect(rect: PageRect): void {
  if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height)) {
    throw new TypeError("pageRect width/height must be finite numbers");
  }
  if (rect.width <= 0 || rect.height <= 0) {
    throw new RangeError("pageRect width/height must be positive");
  }
}
